import { z } from 'zod';
import type { UserId } from './types.ts';

/** PostgreSQL returns ids in lower case, so they are compared in lower case everywhere. */
export const idSchema = <Id extends string>() =>
  z.guid().transform((value) => value.toLowerCase() as Id);

export function parseUserId(header: unknown): UserId | null {
  return idSchema<UserId>().safeParse(header).data ?? null;
}
