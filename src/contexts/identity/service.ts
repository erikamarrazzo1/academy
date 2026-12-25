import { err, ok } from '../../shared/types.ts';
import type { IdentityService, TokenIssuer, UsersRepo } from './types.ts';

export interface IdentityServiceDeps {
  repo: UsersRepo;
  verifyPassword: (password: string, storedHash: string | null) => Promise<boolean>;
  tokens: TokenIssuer;
  now: () => Date;
}

export function createIdentityService({
  repo,
  verifyPassword,
  tokens,
  now,
}: IdentityServiceDeps): IdentityService {
  return {
    async login(email, password) {
      const user = await repo.findByEmail(email);
      const verified = await verifyPassword(password, user?.passwordHash ?? null);
      return user && verified
        ? ok(await tokens.issue(user.id, now()))
        : err({ type: 'InvalidCredentials' });
    },

    authenticate: (token) => tokens.verify(token, now()),
  };
}
