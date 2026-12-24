import { readdir, readFile } from 'node:fs/promises';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { type Migration, type MigrationProvider, Migrator } from 'kysely/migration';
import { loadConfig } from '../src/shared/infrastructure/config.ts';
import { createDatabasePool } from '../src/shared/infrastructure/persistence/database.ts';

const directory = new URL('./migrations/', import.meta.url);

const sqlFiles: MigrationProvider = {
  async getMigrations() {
    const migrations: Record<string, Migration> = {};
    for (const file of await readdir(directory)) {
      const statements = await readFile(new URL(file, directory), 'utf8');
      migrations[file] = {
        up: async (db) => {
          await sql.raw(statements).execute(db);
        },
      };
    }
    return migrations;
  },
};

export async function migrate(databaseUrl: string): Promise<string[]> {
  const db = new Kysely<unknown>({
    dialect: new PostgresDialect({ pool: createDatabasePool(databaseUrl) }),
  });
  try {
    const { error, results } = await new Migrator({ db, provider: sqlFiles }).migrateToLatest();
    if (error) {
      throw error;
    }
    return results?.map((result) => result.migrationName) ?? [];
  } finally {
    await db.destroy();
  }
}

if (import.meta.main) {
  const applied = await migrate(loadConfig(process.env).databaseUrl);
  console.log(applied.length > 0 ? `Applied: ${applied.join(', ')}` : 'Already up to date');
}
