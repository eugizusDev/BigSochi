'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { developerScale, geoPrecision, developmentStatus } from '@bigsochi/domain';
import {
  insertDeveloper,
  updateDeveloper,
  deleteDeveloper,
  countDevelopmentsForDeveloper,
} from '@bigsochi/db';
import { getDb } from '../../../../lib/db';
import { requireAdmin } from '../../../../lib/adminSession';
import { pluralRu, OBJECTS } from '../../../../lib/plural';

// `values` echoes the submitted fields back on failure. React 19 resets an
// uncontrolled <form action={fn}> once the action settles - including on error -
// so without this a rejected save wipes everything the editor just typed.
export type DeveloperFormState = {
  readonly error?: string;
  readonly values?: Readonly<Record<string, string>>;
};

function echo(formData: FormData): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === 'string') {
      out[key] = value;
    }
  }
  return out;
}

const optionalNumber = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? Number(v) : null))
  .refine((v) => v === null || Number.isFinite(v), { message: 'Не число' });

const optionalInt = optionalNumber.refine((v) => v === null || Number.isInteger(v), {
  message: 'Нужно целое число',
});

const optionalText = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v.trim() : null));

// Office coordinates are optional as a PAIR: a lone longitude is meaningless,
// so both must be present or both absent. Enforced in validateOffice below.
const optionalCoord = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? Number(v) : null))
  .refine((v) => v === null || Number.isFinite(v), { message: 'Координата не число' });

const formSchema = z.object({
  id: z.string(),
  name: z.string().min(1, 'Укажите название'),
  slug: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]*$/, 'slug: строчные латиница/цифры/дефис, не с дефиса'),
  legalName: optionalText,
  scale: developerScale,
  officeAddress: optionalText,
  lng: optionalCoord,
  lat: optionalCoord,
  geoPrecision: geoPrecision.optional(),
  phones: z.string().optional(),
  email: optionalText,
  website: optionalText,
  projectsDelivered: optionalInt,
  builtAreaM2: optionalNumber,
  experienceYears: optionalInt,
  foundedYear: optionalInt,
  erzRating: optionalNumber,
  description: optionalText,
  status: developmentStatus,
});

// One phone per line, blanks dropped, duplicates collapsed.
function parsePhones(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  return [...new Set(lines)];
}

function validateOffice(d: z.infer<typeof formSchema>): string | null {
  const hasLng = d.lng !== null;
  const hasLat = d.lat !== null;
  if (hasLng !== hasLat) {
    return 'Координаты офиса: заполните и долготу, и широту, либо оставьте оба поля пустыми';
  }
  if (hasLng && (d.lng! < -180 || d.lng! > 180)) {
    return 'Долгота вне диапазона -180…180';
  }
  if (hasLat && (d.lat! < -90 || d.lat! > 90)) {
    return 'Широта вне диапазона -90…90';
  }
  if (d.erzRating !== null && (d.erzRating < 0 || d.erzRating > 5)) {
    return 'Рейтинг ЕРЗ должен быть от 0 до 5';
  }
  return null;
}

export async function saveDeveloperAction(
  _prev: DeveloperFormState,
  formData: FormData,
): Promise<DeveloperFormState> {
  await requireAdmin();

  const parsed = formSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Проверьте поля формы',
      values: echo(formData),
    };
  }
  const d = parsed.data;

  const officeError = validateOffice(d);
  if (officeError) {
    return { error: officeError, values: echo(formData) };
  }

  const hasPoint = d.lng !== null && d.lat !== null;
  const write = {
    slug: d.slug,
    name: d.name,
    legalName: d.legalName,
    scale: d.scale,
    officeAddress: d.officeAddress,
    lng: d.lng,
    lat: d.lat,
    // Precision only means something when there IS a point. Storing a grade for
    // a missing coordinate would be a claim about nothing.
    geoPrecision: hasPoint ? (d.geoPrecision ?? 'exact') : null,
    phones: parsePhones(d.phones),
    email: d.email,
    website: d.website,
    projectsDelivered: d.projectsDelivered,
    builtAreaM2: d.builtAreaM2,
    experienceYears: d.experienceYears,
    foundedYear: d.foundedYear,
    erzRating: d.erzRating,
    description: d.description,
    status: d.status,
  };

  try {
    const db = getDb();
    if (d.id === 'new') {
      await insertDeveloper(db, write);
    } else {
      await updateDeveloper(db, d.id, write);
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Ошибка сохранения';
    return {
      error: /unique|duplicate/i.test(msg) ? 'Такой slug уже занят' : msg,
      values: echo(formData),
    };
  }

  revalidatePath('/admin/developers');
  revalidatePath('/admin/developments');
  revalidatePath('/developments');
  revalidatePath('/plan');
  redirect('/admin/developers');
}

export async function deleteDeveloperAction(
  _prev: DeveloperFormState,
  formData: FormData,
): Promise<DeveloperFormState> {
  await requireAdmin();
  const id = String(formData.get('id') ?? '');
  if (!id || id === 'new') {
    redirect('/admin/developers');
  }

  const db = getDb();
  // The FK is ON DELETE RESTRICT, so this would fail anyway - but checking up
  // front turns a raw Postgres constraint error into a sentence that says what
  // to do about it. Returned as form state rather than thrown: a blocked delete
  // is an expected outcome, not a crash.
  const projects = await countDevelopmentsForDeveloper(db, id);
  if (projects > 0) {
    return {
      error: `Нельзя удалить: у застройщика ${projects} ${pluralRu(projects, OBJECTS)}. Сначала удалите или переназначьте их.`,
    };
  }

  await deleteDeveloper(db, id);
  revalidatePath('/admin/developers');
  revalidatePath('/admin/developments');
  revalidatePath('/developments');
  redirect('/admin/developers');
}
