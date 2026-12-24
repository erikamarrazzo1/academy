import type { DatabasePool } from '../../shared/database.ts';
import { createCatalogGraphQL } from './graphql.ts';
import { createCatalogRepo } from './repo.ts';
import { createCatalogRoutes } from './routes.ts';
import { createCatalogService } from './service.ts';

export type { CoursePublished } from './types.ts';

export function createCatalogModule({ pool }: { readonly pool: DatabasePool }) {
  const service = createCatalogService({
    repo: createCatalogRepo(pool),
    generateId: () => crypto.randomUUID(),
    now: () => new Date(),
  });
  return {
    service,
    routes: createCatalogRoutes(service),
    graphql: createCatalogGraphQL(service),
  };
}
