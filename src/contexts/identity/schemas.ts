import { z } from 'zod';

export const credentialsSchema = z.object({
  email: z.string().toLowerCase().pipe(z.email()),
  password: z.string().min(1),
});
