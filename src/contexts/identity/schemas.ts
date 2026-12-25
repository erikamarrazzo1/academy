import { z } from 'zod';
import { idSchema } from '../../shared/schemas.ts';
import type { UserId } from '../../shared/types.ts';

export const credentialsSchema = z.object({
  email: z.string().toLowerCase().pipe(z.email()),
  password: z.string().min(1),
});

export const tokenClaimsSchema = z.object({
  sub: idSchema<UserId>(),
  role: z.enum(['teacher', 'learner']),
});
