import { z } from 'zod';

/** PostgreSQL returns ids in lower case, so they are compared in lower case everywhere. */
export const idSchema = <Id extends string>() =>
  z.guid().transform((value) => value.toLowerCase() as Id);
