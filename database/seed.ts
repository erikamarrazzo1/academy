import { hashPassword } from '../src/contexts/identity/index.ts';
import { loadDatabaseConfig } from '../src/shared/config.ts';
import { createDatabasePool } from '../src/shared/database.ts';

const testPassword = 'academy-demo';

const testUsers = [
  { id: '11111111-1111-4111-8111-111111111111', email: 'teacher@academy.test', role: 'teacher' },
  { id: '22222222-2222-4222-8222-222222222222', email: 'learner@academy.test', role: 'learner' },
  {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'other-learner@academy.test',
    role: 'learner',
  },
];

export async function seed(databaseUrl: string): Promise<void> {
  const pool = createDatabasePool(databaseUrl);
  try {
    for (const { id, email, role } of testUsers) {
      await pool.query(
        `insert into identity.users (id, email, password_hash, role) values ($1, $2, $3, $4)
         on conflict (id) do update set email = excluded.email, role = excluded.role`,
        [id, email, await hashPassword(testPassword), role],
      );
    }
  } finally {
    await pool.end();
  }
}

if (import.meta.main) {
  await seed(loadDatabaseConfig(process.env).databaseUrl);
  console.log(`Test users: ${testUsers.map(({ email }) => email).join(', ')}`);
}
