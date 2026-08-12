import { notFound, redirect } from 'next/navigation';
import { findDevelopmentById, listDeveloperPicks } from '@bigsochi/db';
import { getDb } from '../../../../../lib/db';
import { DevelopmentEditor } from './DevelopmentEditor';

type Props = { params: Promise<{ id: string }> };

export default async function DevelopmentEditorPage({ params }: Props) {
  const { id } = await params;
  const db = getDb();

  if (id === 'new') {
    const developers = await listDeveloperPicks(db);
    // A development cannot exist without a developer (NOT NULL FK), so sending
    // the editor to an empty select would be a dead end. Redirect to where the
    // missing prerequisite is created instead.
    if (developers.length === 0) {
      redirect('/admin/developers/new');
    }
    return <DevelopmentEditor development={null} developers={developers} />;
  }

  const [development, developers] = await Promise.all([
    findDevelopmentById(db, id),
    listDeveloperPicks(db),
  ]);
  if (!development) {
    notFound();
  }
  return <DevelopmentEditor development={development} developers={developers} />;
}
