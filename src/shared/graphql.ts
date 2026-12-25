import { readFileSync } from 'node:fs';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { GraphQLError } from 'graphql';
import { createSchema, createYoga } from 'graphql-yoga';
import type { z } from 'zod';
import type { HttpServer } from './server.ts';
import type { CurrentUser, Result, Role, UserId } from './types.ts';

export interface GraphQLContext {
  user: CurrentUser | null;
}

interface ServerContext extends Record<string, unknown> {
  req: FastifyRequest;
  reply: FastifyReply;
}

type SchemaDefinition = Parameters<typeof createSchema<ServerContext & GraphQLContext>>[0];

const rootTypeDefs = readFileSync(new URL('./schema.graphql', import.meta.url), 'utf8');

export interface GraphQLModule {
  typeDefs: string;
  resolvers: Exclude<SchemaDefinition['resolvers'], readonly unknown[] | undefined>;
}

export function registerGraphQL(server: HttpServer, modules: readonly GraphQLModule[]): void {
  const yoga = createYoga<ServerContext, GraphQLContext>({
    schema: createSchema<ServerContext & GraphQLContext>({
      typeDefs: [rootTypeDefs, ...modules.map((module) => module.typeDefs)],
      resolvers: modules.map((module) => module.resolvers),
    }),
    context: ({ req }) => ({ user: req.user }),
    logging: false,
  });

  server.route({
    url: yoga.graphqlEndpoint,
    method: ['GET', 'POST', 'OPTIONS'],
    handler: (req, reply) => yoga.handleNodeRequestAndResponse(req, reply, { req, reply }),
  });
}

export function requireRole({ user }: GraphQLContext, role: Role): UserId {
  if (!user) {
    throw new GraphQLError('An access token is required', {
      extensions: { code: 'Unauthenticated' },
    });
  }
  if (user.role !== role) {
    throw new GraphQLError(`The ${role} role is required`, { extensions: { code: 'Forbidden' } });
  }
  return user.id;
}

export function parseArgs<Schema extends z.ZodType>(
  schema: Schema,
  args: unknown,
): z.output<Schema> {
  const parsed = schema.safeParse(args);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(({ path, message }) => ({ path, message }));
    throw new GraphQLError('Invalid arguments', {
      extensions: { code: 'InvalidRequest', issues },
    });
  }
  return parsed.data;
}

export function valueOrThrow<T>(result: Result<T, { type: string }>): T {
  if (!result.ok) {
    const { type, ...details } = result.error;
    throw new GraphQLError(type, { extensions: { code: type, ...details } });
  }
  return result.value;
}
