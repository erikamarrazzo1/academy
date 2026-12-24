import type { DatabasePool } from '../../shared/database.ts';
import { createCatalogRepo } from './repo.ts';
import { createCatalogService } from './service.ts';
import type { CatalogService } from './types.ts';

export type { CoursePublished } from './types.ts';

export interface CatalogModule {
  readonly service: CatalogService;
}

export function createCatalogModule({ pool }: { readonly pool: DatabasePool }): CatalogModule {
  return {
    service: createCatalogService({
      repo: createCatalogRepo(pool),
      generateId: () => crypto.randomUUID(),
      now: () => new Date(),
    }),
  };
}
