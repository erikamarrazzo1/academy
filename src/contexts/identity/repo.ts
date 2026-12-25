import { Kysely, PostgresDialect } from 'kysely';
import type { DatabasePool } from '../../shared/database.ts';
import type { Role, UserId } from '../../shared/types.ts';
import type { UsersRepo } from './types.ts';

interface IdentityDatabase {
  users: { id: UserId; email: string; password_hash: string; role: Role };
}

export function createUsersRepo(pool: DatabasePool): UsersRepo {
  const db = new Kysely<IdentityDatabase>({
    dialect: new PostgresDialect({ pool }),
  }).withSchema('identity');
  return {
    async findByEmail(email) {
      const row = await db
        .selectFrom('users')
        .selectAll()
        .where('email', '=', email)
        .executeTakeFirst();
      return row
        ? { id: row.id, email: row.email, passwordHash: row.password_hash, role: row.role }
        : null;
    },
  };
}
