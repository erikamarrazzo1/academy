import { z } from 'zod';

const databaseSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

const configSchema = databaseSchema.extend({
  JWT_SECRET: z.string().min(32),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
});

type Environment = Readonly<Record<string, string | undefined>>;

export interface DatabaseConfig {
  databaseUrl: string;
}

export interface Config extends DatabaseConfig {
  jwtSecret: string;
  host: string;
  port: number;
}

export function loadConfig(env: Environment): Config {
  const { DATABASE_URL, JWT_SECRET, HOST, PORT } = parseEnvironment(configSchema, env);
  return { databaseUrl: DATABASE_URL, jwtSecret: JWT_SECRET, host: HOST, port: PORT };
}

export function loadDatabaseConfig(env: Environment): DatabaseConfig {
  return { databaseUrl: parseEnvironment(databaseSchema, env).DATABASE_URL };
}

function parseEnvironment<Schema extends z.ZodType>(
  schema: Schema,
  env: Environment,
): z.output<Schema> {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
