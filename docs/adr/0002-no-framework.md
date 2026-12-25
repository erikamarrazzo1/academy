# 2. No application framework, manual dependency injection

## Context

Frameworks such as NestJS provide structure, dependency injection and conventions. In this project the structure is what I want to design and show.

## Decision

Use libraries, not an application framework. Fastify and GraphQL Yoga are adapters at the edge. Each context exports a factory, such as `createCatalogModule({ pool })`, and `src/app/app.ts` calls the factories and connects the results.

## Alternatives

- **NestJS** is the common choice and suits large teams. Its decorators and container would reach into every layer.
- **A standalone DI container** adds indirection to a dependency graph that fits in one short file.

## Consequences

- Dependencies are plain function arguments, checked by the compiler and visible in one place.
- Tests build a module by calling its factory.
- The domain does not know which HTTP or GraphQL library is used.
- Wiring, error mapping and conventions are ours to maintain.
