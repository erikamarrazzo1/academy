import type { CurrentUser, Result } from '../../shared/types.ts';

export interface User extends CurrentUser {
  readonly email: string;
  readonly passwordHash: string;
}

export interface AccessToken {
  readonly value: string;
  readonly expiresInSeconds: number;
}

export type InvalidCredentials = { type: 'InvalidCredentials' };

export interface UsersRepo {
  findByEmail(email: string): Promise<User | null>;
}

export interface TokenIssuer {
  issue(user: CurrentUser, now: Date): Promise<AccessToken>;
  verify(token: string, now: Date): Promise<CurrentUser | null>;
}

export interface IdentityService {
  login(email: string, password: string): Promise<Result<AccessToken, InvalidCredentials>>;
  authenticate(token: string): Promise<CurrentUser | null>;
}
