import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../../database/migrate.ts';
import { seed } from '../../database/seed.ts';
import { type Application, createApplication } from '../../src/app/app.ts';
import { createTokenIssuer } from '../../src/contexts/identity/security.ts';
import type { CurrentUser, UserId } from '../../src/shared/types.ts';

const jwtSecret = 'a-secret-of-at-least-32-characters';
const authorId = '11111111-1111-4111-8111-111111111111' as UserId;
const author: CurrentUser = { id: authorId, role: 'teacher' };

describe('identity', () => {
  let postgres: StartedPostgreSqlContainer;
  let app: Application;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:17-alpine').start();
    const databaseUrl = postgres.getConnectionUri();
    await migrate(databaseUrl);
    await seed(databaseUrl);
    app = createApplication({ databaseUrl, jwtSecret });
  });

  afterAll(async () => {
    await app?.close();
    await postgres?.stop();
  });

  const send = (url: string, authorization?: string, payload?: object) =>
    app.http.inject({
      method: 'POST',
      url,
      headers: authorization ? { authorization } : {},
      ...(payload ? { payload } : {}),
    });

  const basic = (credentials: string) => `Basic ${Buffer.from(credentials).toString('base64')}`;

  const createCourse = (token: string) => send('/courses', `Bearer ${token}`, { title: 'DDD' });

  it('exchanges email and password for a token that identifies the user', async () => {
    const login = await send('/login', basic('Teacher@academy.test:academy-demo'));
    expect(login.statusCode).toBe(200);
    expect(login.json()).toEqual({
      accessToken: expect.any(String),
      tokenType: 'Bearer',
      expiresIn: 3600,
    });

    const { accessToken } = login.json();
    const course = await createCourse(accessToken);
    expect(course.statusCode).toBe(201);
    expect(course.json().authorId).toBe(authorId);

    const query = 'mutation { createCourse(input: { title: "DDD" }) { authorId } }';
    const graphql = await send('/graphql', `Bearer ${accessToken}`, { query });
    expect(graphql.json()).toEqual({ data: { createCourse: { authorId } } });
  });

  it.each([
    ['a wrong password', basic('teacher@academy.test:wrong')],
    ['an unknown email', basic('nobody@academy.test:academy-demo')],
    ['an empty password', basic('teacher@academy.test:')],
    ['malformed credentials', basic('author')],
    ['unreadable credentials', 'Basic %%%'],
    ['no credentials', undefined],
  ])('rejects a login with %s', async (_case, authorization) => {
    const response = await send('/login', authorization);
    expect(response.statusCode).toBe(401);
    expect(response.headers['www-authenticate']).toMatch(/^Basic/);
    expect(response.json()).toEqual({ error: { type: 'InvalidCredentials' } });
  });

  it('accepts a token for one hour', async () => {
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    const tokens = createTokenIssuer(jwtSecret);

    const recent = await tokens.issue(author, minutesAgo(59));
    expect((await createCourse(recent.value)).statusCode).toBe(201);

    const expired = await createCourse((await tokens.issue(author, minutesAgo(61))).value);
    expect(expired.statusCode).toBe(401);
    expect(expired.headers['www-authenticate']).toBe('Bearer');
    expect(expired.json()).toMatchObject({ error: { type: 'InvalidToken' } });
  });

  it('rejects tokens it did not sign', async () => {
    const forged = await createTokenIssuer('another-secret-of-32-characters!!').issue(
      author,
      new Date(),
    );
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const exp = Math.floor(Date.now() / 1000) + 60;
    const unsigned = `${encode({ alg: 'none' })}.${encode({ iss: 'academy', sub: authorId, role: 'teacher', exp })}.`;

    for (const token of [forged.value, unsigned, 'not-a-token']) {
      expect((await createCourse(token)).statusCode).toBe(401);
    }
  });

  it('stores salted hashes and can seed again without changing them', async () => {
    const client = new Client({ connectionString: postgres.getConnectionUri() });
    await client.connect();
    try {
      const select = 'select email, role, password_hash from identity.users order by email';
      const { rows } = await client.query(select);
      expect(rows).toHaveLength(3);
      expect(new Set(rows.map((row) => row.password_hash)).size).toBe(3);
      expect(JSON.stringify(rows)).not.toContain('academy-demo');

      await seed(postgres.getConnectionUri());
      expect((await client.query(select)).rows).toEqual(rows);
    } finally {
      await client.end();
    }
  });
});
