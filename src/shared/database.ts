import { Pool } from 'pg';

export type DatabasePool = Pool;

export function createDatabasePool(connectionString: string): DatabasePool {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5_000 });
  // Without a listener, an idle connection dropped by the server would crash the process.
  pool.on('error', (error) => console.error('Idle database connection failed', error));
  return pool;
}

export async function isDatabaseReachable(pool: DatabasePool): Promise<boolean> {
  try {
    await pool.query('select 1');
    return true;
  } catch {
    return false;
  }
}
