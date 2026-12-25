import Fastify, { type FastifyError, type FastifyInstance, type FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import type { UserId } from './types.ts';

declare module 'fastify' {
  interface FastifyRequest {
    userId: UserId | null;
  }
}

export type HttpServer = FastifyInstance;

export interface HttpServerDeps {
  isReady: () => Promise<boolean>;
  authenticate: (token: string) => Promise<UserId | null>;
  logger: boolean;
}

export class HttpError extends Error {
  statusCode: number;
  type: string;

  constructor(statusCode: number, type: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.type = type;
  }
}

export function requireUserId({ userId }: FastifyRequest): UserId {
  if (!userId) {
    throw new HttpError(401, 'Unauthenticated', 'An access token is required');
  }
  return userId;
}

export function createHttpServer({ isReady, authenticate, logger }: HttpServerDeps): HttpServer {
  const server = Fastify({ logger });

  server.decorateRequest('userId', null);
  server.addHook('onRequest', async (request) => {
    const [, token] = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '') ?? [];
    if (token) {
      request.userId = await authenticate(token);
      if (!request.userId) {
        throw new HttpError(401, 'InvalidToken', 'The access token is invalid or expired');
      }
    }
  });

  server.setErrorHandler<FastifyError | HttpError | ZodError>((error, request, reply) => {
    if (error instanceof ZodError) {
      const issues = error.issues.map(({ path, message }) => ({ path, message }));
      return reply.code(400).send({ error: { type: 'InvalidRequest', issues } });
    }
    const statusCode = error.statusCode ?? 500;
    if (statusCode >= 500) {
      request.log.error(error);
      return reply.code(500).send({ error: { type: 'InternalError' } });
    }
    if (statusCode === 401) {
      reply.header('www-authenticate', 'Bearer');
    }
    const type = error instanceof HttpError ? error.type : 'InvalidRequest';
    return reply.code(statusCode).send({ error: { type, message: error.message } });
  });

  server.get('/health', async (_request, reply) => {
    const ready = await isReady();
    return reply.code(ready ? 200 : 503).send({ status: ready ? 'ok' : 'unavailable' });
  });

  return server;
}
