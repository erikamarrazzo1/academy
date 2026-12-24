import { createCatalogModule } from '../contexts/catalog/index.ts';
import { createDatabasePool, isDatabaseReachable } from '../shared/database.ts';
import { registerGraphQL } from '../shared/graphql.ts';
import { createHttpServer, type HttpServer } from '../shared/server.ts';

export interface ApplicationOptions {
  readonly databaseUrl: string;
  readonly logger?: boolean;
}

export interface Application {
  readonly http: HttpServer;
  close(): Promise<void>;
}

export function createApplication({
  databaseUrl,
  logger = false,
}: ApplicationOptions): Application {
  const pool = createDatabasePool(databaseUrl);
  const http = createHttpServer({ isReady: () => isDatabaseReachable(pool), logger });

  const catalog = createCatalogModule({ pool });

  http.register(catalog.routes);
  registerGraphQL(http, [catalog.graphql]);

  return {
    http,
    async close() {
      await http.close();
      await pool.end();
    },
  };
}
