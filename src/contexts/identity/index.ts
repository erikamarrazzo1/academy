import type { DatabasePool } from '../../shared/database.ts';
import { createUsersRepo } from './repo.ts';
import { createIdentityRoutes } from './routes.ts';
import { createTokenIssuer, verifyPassword } from './security.ts';
import { createIdentityService } from './service.ts';

export { hashPassword } from './security.ts';

export interface IdentityModuleDeps {
  pool: DatabasePool;
  jwtSecret: string;
}

export function createIdentityModule({ pool, jwtSecret }: IdentityModuleDeps) {
  const service = createIdentityService({
    repo: createUsersRepo(pool),
    verifyPassword,
    tokens: createTokenIssuer(jwtSecret),
    now: () => new Date(),
  });
  return { service, routes: createIdentityRoutes(service) };
}
