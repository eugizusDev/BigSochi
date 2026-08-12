'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  propertyClass,
  propertyType,
  sochiDistrict,
  geoPrecision,
  developmentStatus,
  photoSchema,
} from '@bigsochi/domain';
import { insertDevelopment, updateDevelopment, deleteDevelopment } from '@bigsochi/db';
import { getDb } from '../../../../lib/db';
import { requireAdmin } from '../../../../lib/adminSession';

// `values` echoes the submitted fields back to the editor on failure.
//
// React 19 RESETS an uncontrolled <form action={fn}> once the action settles,
// including when it returns an error. Without this echo, a validation failure
// wipes all thirty fields the editor just filled in - the single worst thing a
// form can do to someone. The editor feeds these back as defaultValue, so a
// rejected save re-renders with the user's own input intact.
export type DevelopmentFormState = {
  readonly error?: string;
  readonly values?: Readonly<Record<string, string>>;
};

// FormData entries are string | File; only the string ones can round-trip
// through a defaultValue, and this form has no file inputs.
function echo(formData: FormData): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === 'string') {
      out[key] = value;
    }
  }
  return out;
}

// Empty string -> null. A blank optional field must mean "unknown", not 0 -
// a development with no published price is a real state ("Цена по запросу").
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

// Checkbox inputs submit "on" when ticked and are absent otherwise.
const checkbox = z
  .string()
  .optional()
  .transform((v) => v === 'on' || v === 'true');

const formSchema = z.object({
  id: z.string(), // 'new' for creation, otherwise a uuid
  name: z.string().min(1, 'Укажите название'),
  slug: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]*$/, 'slug: строчные латиница/цифры/дефис, не с дефиса'),
  developerId: z.string().uuid('Выберите застройщика'),
  propertyClass,
  propertyType,
  district: sochiDistrict,
  locality: optionalText,
  address: z.string().min(1, 'Укажите адрес'),
  lng: z.coerce.number().min(-180).max(180),
  lat: z.coerce.number().min(-90).max(90),
  geoPrecision,
  // Prices are entered in MILLIONS - that is how this market quotes them and
  // how the research reads. Converted to whole rubles below.
  priceFromMln: optionalNumber,
  priceToMln: optionalNumber,
  pricePerM2FromRub: optionalInt,
  areaMinM2: optionalNumber,
  areaMaxM2: optionalNumber,
  buildingsCount: optionalInt,
  floorsMax: optionalInt,
  unitsCount: optionalInt,
  readinessPercent: optionalInt,
  deadline: optionalText,
  isCompleted: checkbox,
  escrow214: checkbox,
  starRating: optionalInt,
  hotelOperator: optionalText,
  expectedYieldPercent: optionalNumber,
  amenities: z.string().optional(),
  description: optionalText,
  photos: z.string().optional(),
  website: optionalText,
  salesPhone: optionalText,
  salesAddress: optionalText,
  dataNote: optionalText,
  status: developmentStatus,
});

// Millions -> whole rubles. Math.round is REQUIRED, not defensive: 6.6 * 1e6
// evaluates to 6600000.000000001 in IEEE-754, and a fractional value passed to
// a bigint column throws.
const mlnToRub = (mln: number | null): number | null =>
  mln === null ? null : Math.round(mln * 1_000_000);

// One amenity per line. Blank lines dropped, duplicates collapsed, order kept -
// the order is editorial (what to lead with), so it must survive a save.
function parseAmenities(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  return [...new Set(lines)];
}

// Photos travel as a JSON string in a hidden field. Parsing is defensive: a
// corrupt payload must not block the whole save (the rest of the row is valid),
// so we drop to an empty gallery. Shape and URL validation live in photoSchema.
function parsePhotos(raw: string | undefined): z.infer<typeof photoSchema>[] {
  if (!raw || raw.trim() === '') {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .map((p) => photoSchema.safeParse(p))
      .filter((r): r is { success: true; data: z.infer<typeof photoSchema> } => r.success)
      .map((r) => r.data);
  } catch {
    return [];
  }
}

// Cross-field rules the DB also enforces via CHECK constraints. Caught here so
// the editor shows a sentence instead of a Postgres constraint name.
function validateBands(d: z.infer<typeof formSchema>): string | null {
  const from = d.priceFromMln;
  const to = d.priceToMln;
  if (from !== null && to !== null && from > to) {
    return 'Цена «от» больше цены «до»';
  }
  if (d.areaMinM2 !== null && d.areaMaxM2 !== null && d.areaMinM2 > d.areaMaxM2) {
    return 'Минимальная площадь больше максимальной';
  }
  if (d.readinessPercent !== null && (d.readinessPercent < 0 || d.readinessPercent > 100)) {
    return 'Готовность должна быть от 0 до 100';
  }
  if (d.starRating !== null && (d.starRating < 1 || d.starRating > 5)) {
    return 'Звёздность должна быть от 1 до 5';
  }
  return null;
}

export async function saveDevelopmentAction(
  _prev: DevelopmentFormState,
  formData: FormData,
): Promise<DevelopmentFormState> {
  await requireAdmin();

  const parsed = formSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Проверьте поля формы',
      values: echo(formData),
    };
  }
  const d = parsed.data;

  const bandError = validateBands(d);
  if (bandError) {
    return { error: bandError, values: echo(formData) };
  }

  const write = {
    slug: d.slug,
    name: d.name,
    developerId: d.developerId,
    propertyClass: d.propertyClass,
    propertyType: d.propertyType,
    district: d.district,
    locality: d.locality,
    address: d.address,
    lng: d.lng,
    lat: d.lat,
    geoPrecision: d.geoPrecision,
    priceFromRub: mlnToRub(d.priceFromMln),
    priceToRub: mlnToRub(d.priceToMln),
    pricePerM2FromRub: d.pricePerM2FromRub,
    areaMinM2: d.areaMinM2,
    areaMaxM2: d.areaMaxM2,
    buildingsCount: d.buildingsCount,
    floorsMax: d.floorsMax,
    unitsCount: d.unitsCount,
    readinessPercent: d.readinessPercent,
    deadline: d.deadline,
    isCompleted: d.isCompleted,
    escrow214: d.escrow214,
    starRating: d.starRating,
    hotelOperator: d.hotelOperator,
    expectedYieldPercent: d.expectedYieldPercent,
    amenities: parseAmenities(d.amenities),
    description: d.description,
    photos: parsePhotos(d.photos),
    website: d.website,
    salesPhone: d.salesPhone,
    salesAddress: d.salesAddress,
    dataNote: d.dataNote,
    status: d.status,
  };

  try {
    const db = getDb();
    if (d.id === 'new') {
      await insertDevelopment(db, write);
    } else {
      await updateDevelopment(db, d.id, write);
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Ошибка сохранения';
    return {
      error: /unique|duplicate/i.test(msg) ? 'Такой slug уже занят' : msg,
      values: echo(formData),
    };
  }

  // A development edit changes the map layer and the public catalogue.
  revalidatePath('/admin/developments');
  revalidatePath('/developments');
  revalidatePath('/plan');
  redirect('/admin/developments');
}

export async function deleteDevelopmentAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get('id') ?? '');
  if (id && id !== 'new') {
    await deleteDevelopment(getDb(), id);
    revalidatePath('/admin/developments');
    revalidatePath('/developments');
    revalidatePath('/plan');
  }
  redirect('/admin/developments');
}
