import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/shared/infrastructure/config.ts';

const databaseUrl = 'postgres://academy:academy@localhost:5433/academy';

describe('loadConfig', () => {
  it('applies the defaults', () => {
    expect(loadConfig({ DATABASE_URL: databaseUrl })).toEqual({
      databaseUrl,
      host: '127.0.0.1',
      port: 3000,
    });
  });

  it.each([
    ['a missing database url', {}, /DATABASE_URL/],
    ['a non-postgres database url', { DATABASE_URL: 'mysql://localhost/x' }, /DATABASE_URL/],
    ['an invalid port', { DATABASE_URL: databaseUrl, PORT: 'abc' }, /PORT/],
  ])('rejects %s', (_case, env, message) => {
    expect(() => loadConfig(env)).toThrow(message);
  });
});
