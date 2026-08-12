import { sql } from 'drizzle-orm';
import type { Database } from './client';

// Cascade anonymization for a 152-FZ account-deletion request. Severs identity
// while keeping content in the graph. All steps run in one transaction:
//   1. detach content (routes/reviews -> owner NULL + is_anonymized)
//   2. revoke outstanding consents
//   3. strip PII from user_account, leaving an anonymized tombstone row
export async function anonymizeUser(db: Database, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`update route set owner_user_id = null, is_anonymized = true where owner_user_id = ${userId}`,
    );
    await tx.execute(
      sql`update review set author_user_id = null, is_anonymized = true where author_user_id = ${userId}`,
    );
    await tx.execute(
      sql`update consent set revoked_at = now() where user_id = ${userId} and revoked_at is null`,
    );
    await tx.execute(
      sql`update user_account set email = null, display_name = null, is_anonymized = true, deleted_at = now() where id = ${userId}`,
    );
  });
}
