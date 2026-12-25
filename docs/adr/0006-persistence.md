# 6. Kysely and SQL migrations

## Context

The rules depend on database features: transactions, row and advisory locks, unique constraints, `on conflict`, `skip locked`. The persistence library must not hide them or shape the domain model.

## Decision

Use Kysely as a typed query builder and plain SQL for migrations. Aggregates expose a plain state object, and only `repo.ts` knows how it maps to tables. The numbered files in `database/migrations` are run by a small script.

## Alternatives

- **Drizzle** is close to this choice and derives types from a schema in TypeScript, which would then be a second description of the database next to the SQL.
- **Prisma or TypeORM** are more productive for simple data access, but bring their own model and make locks and conflict handling harder to express.
- **Plain `pg`** gives full control without checking column names and result types.

## Consequences

- Queries read like the SQL they produce, and locks are explicit.
- The domain contains no persistence code.
- Table types are written by hand and can drift from the migrations. The integration tests on a real PostgreSQL catch it.
