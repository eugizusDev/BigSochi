import { notFound } from 'next/navigation';
import { findDeveloperById, countDevelopmentsForDeveloper } from '@bigsochi/db';
import { getDb } from '../../../../../lib/db';
import { DeveloperEditor } from './DeveloperEditor';

type Props = { params: Promise<{ id: string }> };

export default async function DeveloperEditorPage({ params }: Props) {
  const { id } = await params;
  const db = getDb();

  if (id === 'new') {
    return <DeveloperEditor developer={null} projectCount={0} />;
  }

  const developer = await findDeveloperById(db, id);
  if (!developer) {
    notFound();
  }
  // Drives the delete button's warning: the FK is RESTRICT, so an editor must
  // learn a delete is blocked BEFORE clicking, not from an error afterwards.
  const projectCount = await countDevelopmentsForDeveloper(db, id);
  return <DeveloperEditor developer={developer} projectCount={projectCount} />;
}
