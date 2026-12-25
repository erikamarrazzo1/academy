import type { Result, UserId } from '../../shared/types.ts';

export interface User {
  readonly id: UserId;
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
  issue(userId: UserId, now: Date): Promise<AccessToken>;
  verify(token: string, now: Date): Promise<UserId | null>;
}

export interface IdentityService {
  login(email: string, password: string): Promise<Result<AccessToken, InvalidCredentials>>;
  authenticate(token: string): Promise<UserId | null>;
}
