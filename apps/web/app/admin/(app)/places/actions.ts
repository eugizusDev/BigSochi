'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { poiCategory, poiTier, poiStatus, factualAttrsSchema, photoSchema } from '@bigsochi/domain';
import { insertPoi, updatePoi, deletePoi } from '@bigsochi/db';
import { getDb } from '../../../../lib/db';
import { requireAdmin } from '../../../../lib/adminSession';

export type PoiFormState = { readonly error?: string };

// Empty string -> null; otherwise a finite number. Used for optional numeric
// fields (elevation) where a blank input must mean "unknown", not 0.
const optionalNumber = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? Number(v) : null))
  .refine((v) => v === null || Number.isFinite(v), { message: 'Не число' });

const optionalText = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v.trim() : null));

const formSchema = z.object({
  id: z.string(), // 'new' for creation, otherwise a uuid
  name: z.string().min(1, 'Укажите название'),
  slug: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]*$/, 'slug: строчные латиница/цифры/дефис, не с дефиса'),
  category: poiCategory,
  tier: poiTier,
  status: poiStatus,
  description: optionalText,
  lng: z.coerce.number().min(-180).max(180),
  lat: z.coerce.number().min(-90).max(90),
  elevationM: optionalNumber,
  factualAttrs: z.string().optional(),
  photos: z.string().optional(),
  relatedRouteIds: z.string().optional(),
});

function parseFactualAttrs(raw: string | undefined): z.infer<typeof factualAttrsSchema> {
  if (!raw || raw.trim() === '') {
    return {};
  }
  try {
    return factualAttrsSchema.parse(JSON.parse(raw));
  } catch {
    // A corrupt hidden field must not block a save; drop to empty rather than 500.
    return {};
  }
}

// Photos travel as a JSON string in a hidden form field. Parsing is defensive:
// a corrupt payload must not block the whole save (the rest of the row is
// valid), so we drop to an empty gallery and let the editor re-add photos.
// URL and shape validation happen inside photoSchema; anything that fails is
// silently dropped rather than 500'ing.
function parsePhotos(raw: string | undefined): z.infer<typeof photoSchema>[] {
  if (!raw || raw.trim() === '') {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((p) => photoSchema.safeParse(p))
      .filter((r): r is { success: true; data: z.infer<typeof photoSchema> } => r.success)
      .map((r) => r.data);
  } catch {
    return [];
  }
}

// Route ids arrive as a JSON string array. Anything that is not a well-formed
// uuid is silently dropped — the picker only offers valid rows, so an invalid
// value here means someone hand-crafted a request; we drop it rather than
// letting a bogus id reach the DB (which would fail the ::uuid cast anyway).
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function parseRouteIds(raw: string | undefined): string[] {
  if (!raw || raw.trim() === '') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cleaned = parsed.filter((v): v is string => typeof v === 'string' && uuidRe.test(v));
    return [...new Set(cleaned)];
  } catch {
    return [];
  }
}

export async function savePoiAction(
  _prev: PoiFormState,
  formData: FormData,
): Promise<PoiFormState> {
  await requireAdmin();

  const parsed = formSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Проверьте поля формы' };
  }
  const d = parsed.data;
  const write = {
    slug: d.slug,
    name: d.name,
    category: d.category,
    description: d.description,
    tier: d.tier,
    status: d.status,
    elevationM: d.elevationM,
    lng: d.lng,
    lat: d.lat,
    factualAttrs: parseFactualAttrs(d.factualAttrs),
    photos: parsePhotos(d.photos),
    relatedRouteIds: parseRouteIds(d.relatedRouteIds),
  };

  try {
    const db = getDb();
    if (d.id === 'new') {
      await insertPoi(db, write);
    } else {
      await updatePoi(db, d.id, write);
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Ошибка сохранения';
    // Surface the common unique-slug collision in plain language.
    return { error: /unique|duplicate/i.test(msg) ? 'Такой slug уже занят' : msg };
  }

  // A POI edit changes the map and the public catalogue, so drop their caches.
  revalidatePath('/admin/places');
  revalidatePath('/plan');
  revalidatePath('/places');
  revalidatePath('/routes');
  redirect('/admin/places');
}

export async function deletePoiAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get('id') ?? '');
  if (id && id !== 'new') {
    await deletePoi(getDb(), id);
    revalidatePath('/admin/places');
    revalidatePath('/plan');
    revalidatePath('/places');
  }
  redirect('/admin/places');
}
