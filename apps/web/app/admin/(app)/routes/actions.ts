'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { insertStarterRoute, updateStarterRoute, deleteStarterRoute } from '@bigsochi/db';
import { getDb } from '../../../../lib/db';
import { requireAdmin } from '../../../../lib/adminSession';

export type RouteFormState = { readonly error?: string };

const waypointSchema = z.object({
  lng: z.number().min(-180).max(180),
  lat: z.number().min(-90).max(90),
});

// Waypoints ride in a hidden field as JSON (the map builds them, not text
// inputs). Two is the floor - a route needs a start and an end - and it matches
// the CHECK constraint in migration 0004, so rejecting here gives a friendly
// message instead of a raw Postgres error.
function parseWaypoints(raw: string | undefined): { lng: number; lat: number }[] {
  const parsed = z
    .array(waypointSchema)
    .min(2)
    .safeParse(JSON.parse(raw || '[]'));
  if (!parsed.success) {
    throw new Error('Нужно минимум 2 точки на карте');
  }
  return parsed.data;
}

const formSchema = z.object({
  id: z.string(),
  title: z.string().min(1, 'Укажите название'),
  slug: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]*$/, 'slug: строчные латиница/цифры/дефис, не с дефиса'),
  summary: z.string().min(1, 'Добавьте краткое описание'),
  mode: z.enum(['foot', 'bike', 'car']),
  status: z.enum(['draft', 'published']),
  position: z.coerce.number().int().min(0).default(0),
  waypoints: z.string().optional(),
});

export async function saveRouteAction(
  _prev: RouteFormState,
  formData: FormData,
): Promise<RouteFormState> {
  await requireAdmin();

  const parsed = formSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Проверьте поля формы' };
  }
  const d = parsed.data;

  let waypoints: { lng: number; lat: number }[];
  try {
    waypoints = parseWaypoints(d.waypoints);
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Неверные точки маршрута' };
  }

  const input = {
    slug: d.slug,
    title: d.title,
    summary: d.summary,
    mode: d.mode,
    status: d.status,
    position: d.position,
    waypoints,
  };

  try {
    const db = getDb();
    if (d.id === 'new') {
      await insertStarterRoute(db, input);
    } else {
      await updateStarterRoute(db, d.id, input);
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Ошибка сохранения';
    return { error: /unique|duplicate/i.test(msg) ? 'Такой slug уже занят' : msg };
  }

  // A route edit changes the public catalogue and the planner deep-links.
  revalidatePath('/admin/routes');
  revalidatePath('/routes');
  redirect('/admin/routes');
}

export async function deleteRouteAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get('id') ?? '');
  if (id && id !== 'new') {
    await deleteStarterRoute(getDb(), id);
    revalidatePath('/admin/routes');
    revalidatePath('/routes');
  }
  redirect('/admin/routes');
}
