import Fastify, { type FastifyInstance } from 'fastify';

export type HttpServer = FastifyInstance;

export interface HttpServerDeps {
  readonly isReady: () => Promise<boolean>;
  readonly logger: boolean;
}

export function createHttpServer({ isReady, logger }: HttpServerDeps): HttpServer {
  const server = Fastify({ logger });

  server.get('/health', async (_request, reply) => {
    const ready = await isReady();
    return reply.code(ready ? 200 : 503).send({ status: ready ? 'ok' : 'unavailable' });
  });

  return server;
}
