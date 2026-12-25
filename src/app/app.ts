import { createCatalogModule } from '../contexts/catalog/index.ts';
import { createCertificationModule } from '../contexts/certification/index.ts';
import { createEnrollmentsModule } from '../contexts/enrollments/index.ts';
import { createDatabasePool, isDatabaseReachable } from '../shared/database.ts';
import { createEventDelivery, type EventDelivery } from '../shared/events.ts';
import { registerGraphQL } from '../shared/graphql.ts';
import { createHttpServer, type HttpServer } from '../shared/server.ts';

export interface ApplicationOptions {
  databaseUrl: string;
  logger?: boolean;
}

export interface Application {
  http: HttpServer;
  events: EventDelivery;
  close(): Promise<void>;
}

export function createApplication({
  databaseUrl,
  logger = false,
}: ApplicationOptions): Application {
  const pool = createDatabasePool(databaseUrl);
  const http = createHttpServer({ isReady: () => isDatabaseReachable(pool), logger });

  const catalog = createCatalogModule({ pool });
  const enrollments = createEnrollmentsModule({ pool });
  const certification = createCertificationModule({ pool });

  const events = createEventDelivery({
    pool,
    schemas: ['catalog', 'enrollments'],
    subscriptions: [...enrollments.subscriptions, ...certification.subscriptions],
    onError: (error) => http.log.error(error, 'Event delivery failed'),
  });

  http.register(catalog.routes);
  http.register(enrollments.routes);
  http.register(certification.routes);
  registerGraphQL(http, [catalog.graphql, enrollments.graphql, certification.graphql]);

  return {
    http,
    events,
    async close() {
      await http.close();
      await events.stop();
      await pool.end();
    },
  };
}
