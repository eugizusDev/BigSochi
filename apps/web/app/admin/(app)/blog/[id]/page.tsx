import { notFound } from 'next/navigation';
import { findArticleById } from '@bigsochi/db';
import { getDb } from '../../../../../lib/db';
import { ArticleEditor } from './ArticleEditor';

type Props = { params: Promise<{ id: string }> };

export default async function BlogEditorPage({ params }: Props) {
  const { id } = await params;
  if (id === 'new') {
    return <ArticleEditor article={null} />;
  }
  const article = await findArticleById(getDb(), id);
  if (!article) {
    notFound();
  }
  return <ArticleEditor article={article} />;
}
