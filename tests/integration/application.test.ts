import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../../database/migrate.ts';
import { type Application, createApplication } from '../../src/app/app.ts';

const jwtSecret = 'a-secret-of-at-least-32-characters';

describe('application', () => {
  let postgres: StartedPostgreSqlContainer;
  let app: Application;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:17-alpine').start();
    app = createApplication({ databaseUrl: postgres.getConnectionUri(), jwtSecret });
  });

  afterAll(async () => {
    await app?.close();
    await postgres?.stop();
  });

  it('creates a schema for each context, and migrating again changes nothing', async () => {
    const databaseUrl = postgres.getConnectionUri();
    expect(await migrate(databaseUrl)).toEqual([
      '0001_catalog_event_tables.sql',
      '0002_catalog_courses.sql',
      '0003_enrollments.sql',
      '0004_certification.sql',
      '0005_identity.sql',
      '0006_user_roles.sql',
      '0007_course_author.sql',
    ]);
    expect(await migrate(databaseUrl)).toEqual([]);

    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      const { rows } = await client.query<{ name: string }>(
        `select table_schema || '.' || table_name as name
         from information_schema.tables
         where table_name in ('outbox', 'processed_events')
         order by name`,
      );
      expect(rows.map((row) => row.name)).toEqual([
        'catalog.outbox',
        'catalog.processed_events',
        'certification.processed_events',
        'enrollments.outbox',
        'enrollments.processed_events',
      ]);
    } finally {
      await client.end();
    }
  });

  it('is healthy when the database answers', async () => {
    const response = await app.http.inject('/health');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('is unavailable when the database does not answer', async () => {
    const offline = createApplication({
      databaseUrl: 'postgres://nobody@127.0.0.1:1/none',
      jwtSecret,
    });
    try {
      const response = await offline.http.inject('/health');
      expect(response.statusCode).toBe(503);
    } finally {
      await offline.close();
    }
  });
});
