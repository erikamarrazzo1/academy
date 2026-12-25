import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, {
  type FastifyBaseLogger,
  type FastifyError,
  type FastifyInstance,
  type FastifyRequest,
  type RawReplyDefaultExpression,
  type RawRequestDefaultExpression,
  type RawServerDefault,
} from 'fastify';
import { jsonSchemaTransform, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { ZodError, type ZodType } from 'zod';
import type { CurrentUser, Role, UserId } from './types.ts';

declare module 'fastify' {
  interface FastifyRequest {
    user: CurrentUser | null;
  }
}

export type HttpServer = FastifyInstance<
  RawServerDefault,
  RawRequestDefaultExpression,
  RawReplyDefaultExpression,
  FastifyBaseLogger,
  ZodTypeProvider
>;

export const bearerAuth = [{ bearerAuth: [] }];
export const basicAuth = [{ basicAuth: [] }];

export interface HttpServerDeps {
  isReady: () => Promise<boolean>;
  authenticate: (token: string) => Promise<CurrentUser | null>;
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

export function requireRole({ user }: FastifyRequest, role: Role): UserId {
  if (!user) {
    throw new HttpError(401, 'Unauthenticated', 'An access token is required');
  }
  if (user.role !== role) {
    throw new HttpError(403, 'Forbidden', `The ${role} role is required`);
  }
  return user.id;
}

export function createHttpServer({ isReady, authenticate, logger }: HttpServerDeps): HttpServer {
  const server = Fastify({ logger }).withTypeProvider<ZodTypeProvider>();

  server.setValidatorCompiler<ZodType>(({ schema }) => (data) => {
    const parsed = schema.safeParse(data);
    return parsed.success ? { value: parsed.data } : { error: parsed.error };
  });

  server.register(swagger, {
    openapi: {
      info: { title: 'academy', version: '1.0.0' },
      components: {
        securitySchemes: {
          basicAuth: { type: 'http', scheme: 'basic' },
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        },
      },
    },
    transform: jsonSchemaTransform,
  });
  server.register(swaggerUi, { routePrefix: '/docs' });

  server.decorateRequest('user', null);
  server.addHook('onRequest', async (request) => {
    const [, token] = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '') ?? [];
    if (token) {
      request.user = await authenticate(token);
      if (!request.user) {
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
