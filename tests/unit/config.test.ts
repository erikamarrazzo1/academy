import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/shared/config.ts';

const databaseUrl = 'postgres://academy:academy@localhost:5433/academy';
const jwtSecret = 'a-secret-of-at-least-32-characters';

describe('loadConfig', () => {
  it('applies the defaults', () => {
    expect(loadConfig({ DATABASE_URL: databaseUrl, JWT_SECRET: jwtSecret })).toEqual({
      databaseUrl,
      jwtSecret,
      host: '127.0.0.1',
      port: 3000,
    });
  });

  it.each([
    ['a missing database url', {}, /DATABASE_URL/],
    ['a non-postgres database url', { DATABASE_URL: 'mysql://localhost/x' }, /DATABASE_URL/],
    ['a short secret', { DATABASE_URL: databaseUrl, JWT_SECRET: 'short' }, /JWT_SECRET/],
    ['an invalid port', { DATABASE_URL: databaseUrl, PORT: 'abc' }, /PORT/],
  ])('rejects %s', (_case, env, message) => {
    expect(() => loadConfig(env)).toThrow(message);
  });
});
