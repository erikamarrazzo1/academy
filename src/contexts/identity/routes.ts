import { basicAuth, type HttpServer } from '../../shared/server.ts';
import { credentialsSchema } from './schemas.ts';
import type { IdentityService } from './types.ts';

export function createIdentityRoutes(service: IdentityService) {
  return async (server: HttpServer): Promise<void> => {
    server.post(
      '/login',
      { schema: { tags: ['identity'], summary: 'Get an access token', security: basicAuth } },
      async (request, reply) => {
        const credentials = parseBasicAuth(request.headers.authorization);
        const token = credentials && (await service.login(credentials.email, credentials.password));
        if (!token?.ok) {
          return reply
            .code(401)
            .header('www-authenticate', 'Basic realm="academy"')
            .send({ error: { type: 'InvalidCredentials' } });
        }
        return reply.header('cache-control', 'no-store').send({
          accessToken: token.value.value,
          tokenType: 'Bearer',
          expiresIn: token.value.expiresInSeconds,
        });
      },
    );
  };
}

function parseBasicAuth(header = '') {
  const [, encoded = ''] = /^Basic (\S+)$/i.exec(header) ?? [];
  const decoded = Buffer.from(encoded, 'base64').toString('utf8');
  const separator = decoded.indexOf(':');
  const credentials = {
    email: decoded.slice(0, separator),
    password: decoded.slice(separator + 1),
  };
  return credentialsSchema.safeParse(credentials).data ?? null;
}
