import { sql } from 'drizzle-orm';
import type { Database } from './client';

export type AdminUserRow = {
  readonly id: string;
  readonly username: string;
  readonly passwordHash: string;
  readonly createdAt: Date;
  readonly lastLoginAt: Date | null;
};

// Auth flow reads by username; the caller then bcrypt.compares the hash.
export async function findAdminByUsername(
  db: Database,
  username: string,
): Promise<AdminUserRow | null> {
  const rows = (await db.execute(sql`
    select id, username, password_hash, created_at, last_login_at
    from admin_user
    where username = ${username.toLowerCase()}
    limit 1
  `)) as unknown as AdminUserRow[];
  return rows[0] ?? null;
}

export async function countAdmins(db: Database): Promise<number> {
  const rows = (await db.execute(
    sql`select count(*)::int as n from admin_user`,
  )) as unknown as { n: number }[];
  return rows[0]?.n ?? 0;
}

// V1 admin bootstrap: if the table is empty AND ADMIN_USERNAME/ADMIN_PASSWORD
// are set in env, seed the first admin. Callers invoke this lazily on the
// first admin request; it is idempotent (skips if any admin exists).
export async function insertAdmin(
  db: Database,
  username: string,
  passwordHash: string,
): Promise<void> {
  await db.execute(sql`
    insert into admin_user (username, password_hash)
    values (${username.toLowerCase()}, ${passwordHash})
    on conflict (username) do nothing
  `);
}

export async function touchAdminLogin(db: Database, id: string): Promise<void> {
  await db.execute(sql`
    update admin_user set last_login_at = now() where id = ${id}
  `);
}
