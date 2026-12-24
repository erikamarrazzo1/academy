import { createHttpServer, type HttpServer } from '../shared/infrastructure/http/http-server.ts';
import {
  createDatabasePool,
  isDatabaseReachable,
} from '../shared/infrastructure/persistence/database.ts';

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

  return {
    http,
    async close() {
      await http.close();
      await pool.end();
    },
  };
}
