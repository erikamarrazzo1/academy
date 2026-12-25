import { readFileSync } from 'node:fs';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { GraphQLError } from 'graphql';
import { createSchema, createYoga } from 'graphql-yoga';
import type { z } from 'zod';
import { getUserId, type HttpServer } from './server.ts';
import type { Result, UserId } from './types.ts';

export interface GraphQLContext {
  userId: UserId | null;
}

interface ServerContext extends Record<string, unknown> {
  req: FastifyRequest;
  reply: FastifyReply;
}

type SchemaDefinition = Parameters<typeof createSchema<ServerContext & GraphQLContext>>[0];

const rootTypeDefs = readFileSync(new URL('./schema.graphql', import.meta.url), 'utf8');

/** The part of the schema owned by one context. */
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
    context: ({ req }) => ({ userId: getUserId(req) }),
    logging: false,
  });

  server.route({
    url: yoga.graphqlEndpoint,
    method: ['GET', 'POST', 'OPTIONS'],
    handler: (req, reply) => yoga.handleNodeRequestAndResponse(req, reply, { req, reply }),
  });
}

export function requireUser({ userId }: GraphQLContext): UserId {
  if (!userId) {
    throw new GraphQLError('The x-user-id header must contain a UUID', {
      extensions: { code: 'MissingUser' },
    });
  }
  return userId;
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
