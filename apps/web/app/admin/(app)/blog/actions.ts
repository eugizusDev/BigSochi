'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { insertArticle, updateArticle, deleteArticle } from '@bigsochi/db';
import { getDb } from '../../../../lib/db';
import { requireAdmin } from '../../../../lib/adminSession';

export type ArticleFormState = { readonly error?: string };

// Sections arrive as a JSON string from the hidden input that the client
// component keeps in sync. We validate it is parseable JSON array and let the
// DB's jsonb cast handle deeper structure.
const sectionsField = z
  .string()
  .min(1, 'Нет блоков')
  .transform((v) => {
    try {
      const parsed: unknown = JSON.parse(v);
      if (!Array.isArray(parsed)) throw new Error('not array');
      return parsed;
    } catch {
      return null;
    }
  })
  .refine((v) => v !== null, { message: 'Блоки повреждены — обновите страницу' });

// Published articles must have a date; drafts must not carry one.
const formSchema = z
  .object({
    id: z.string(),
    slug: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]*$/, 'slug: строчные латиница/цифры/дефис, не начинается с дефиса'),
    title: z.string().min(1, 'Укажите заголовок'),
    excerpt: z.string().min(1, 'Укажите аннотацию'),
    status: z.enum(['draft', 'published']),
    publishedAt: z
      .string()
      .optional()
      .transform((v) => (v && v.trim() !== '' ? v.trim() : null)),
    readingMinutes: z.coerce.number().int().min(1, 'Время чтения должно быть больше 0'),
    sections: sectionsField,
  })
  .refine((d) => !(d.status === 'published' && d.publishedAt === null), {
    message: 'Опубликованной статье нужна дата публикации',
    path: ['publishedAt'],
  })
  .refine((d) => !(d.status === 'draft' && d.publishedAt !== null), {
    message: 'Черновик не должен иметь дату публикации',
    path: ['publishedAt'],
  });

export async function saveArticleAction(
  _prev: ArticleFormState,
  formData: FormData,
): Promise<ArticleFormState> {
  await requireAdmin();

  const parsed = formSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Проверьте поля формы' };
  }
  const d = parsed.data;

  const input = {
    slug: d.slug,
    title: d.title,
    excerpt: d.excerpt,
    status: d.status,
    publishedAt: d.publishedAt,
    readingMinutes: d.readingMinutes,
    sections: d.sections,
  };

  try {
    const db = getDb();
    if (d.id === 'new') {
      await insertArticle(db, input);
    } else {
      await updateArticle(db, d.id, input);
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Ошибка сохранения';
    // Unique constraint on slug fires with "unique" or "duplicate" in the message.
    return { error: /unique|duplicate/i.test(msg) ? 'Такой slug уже занят' : msg };
  }

  // Drop caches for both admin list and public blog pages.
  revalidatePath('/admin/blog');
  revalidatePath('/blog');
  revalidatePath(`/blog/${d.slug}`);
  redirect('/admin/blog');
}

export async function deleteArticleAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get('id') ?? '');
  if (id && id !== 'new') {
    await deleteArticle(getDb(), id);
    revalidatePath('/admin/blog');
    revalidatePath('/blog');
  }
  redirect('/admin/blog');
}
