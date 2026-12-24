import Fastify, { type FastifyError, type FastifyInstance, type FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { parseUserId } from './schemas.ts';
import type { UserId } from './types.ts';

export type HttpServer = FastifyInstance;

export interface HttpServerDeps {
  readonly isReady: () => Promise<boolean>;
  readonly logger: boolean;
}

export class HttpError extends Error {
  readonly statusCode: number;
  readonly type: string;

  constructor(statusCode: number, type: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.type = type;
  }
}

export function getUserId(request: FastifyRequest): UserId | null {
  return parseUserId(request.headers['x-user-id']);
}

export function requireUserId(request: FastifyRequest): UserId {
  const userId = getUserId(request);
  if (!userId) {
    throw new HttpError(401, 'MissingUser', 'The x-user-id header must contain a UUID');
  }
  return userId;
}

export function createHttpServer({ isReady, logger }: HttpServerDeps): HttpServer {
  const server = Fastify({ logger });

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
    const type = error instanceof HttpError ? error.type : 'InvalidRequest';
    return reply.code(statusCode).send({ error: { type, message: error.message } });
  });

  server.get('/health', async (_request, reply) => {
    const ready = await isReady();
    return reply.code(ready ? 200 : 503).send({ status: ready ? 'ok' : 'unavailable' });
  });

  return server;
}
