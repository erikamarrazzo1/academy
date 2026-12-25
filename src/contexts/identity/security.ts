import { randomBytes, type ScryptOptions, scrypt, timingSafeEqual } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import { JOSEError } from 'jose/errors';
import { tokenClaimsSchema } from './schemas.ts';
import type { TokenIssuer } from './types.ts';

const scryptOptions: ScryptOptions = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const hashLength = 32;
const tokenLifetimeSeconds = 60 * 60;
const algorithm = 'HS256';
const issuer = 'academy';

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await deriveHash(password, salt);
  return `${salt.toString('base64')}:${hash.toString('base64')}`;
}

/** Hashes even without a stored hash, so response times do not reveal which emails exist. */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const [salt = '', hash = ''] = stored?.split(':') ?? [];
  const expected = Buffer.from(hash, 'base64');
  const actual = await deriveHash(password, Buffer.from(salt, 'base64'));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function deriveHash(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, hashLength, scryptOptions, (error, hash) =>
      error ? reject(error) : resolve(hash),
    );
  });
}

export function createTokenIssuer(secret: string): TokenIssuer {
  const key = new TextEncoder().encode(secret);
  return {
    async issue({ id, role }, now) {
      const issuedAt = Math.floor(now.getTime() / 1000);
      const value = await new SignJWT({ role })
        .setProtectedHeader({ alg: algorithm })
        .setIssuer(issuer)
        .setSubject(id)
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + tokenLifetimeSeconds)
        .sign(key);
      return { value, expiresInSeconds: tokenLifetimeSeconds };
    },

    async verify(token, now) {
      try {
        const { payload } = await jwtVerify(token, key, {
          algorithms: [algorithm],
          issuer,
          requiredClaims: ['exp'],
          currentDate: now,
        });
        const claims = tokenClaimsSchema.safeParse(payload).data;
        return claims ? { id: claims.sub, role: claims.role } : null;
      } catch (error) {
        if (error instanceof JOSEError) {
          return null;
        }
        throw error;
      }
    },
  };
}
