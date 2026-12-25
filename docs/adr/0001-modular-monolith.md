# 1. Modular monolith

## Context

The domain has three areas with different rules and vocabulary: catalog, enrollments and certification. One person develops it, and it has to run locally with one command.

## Decision

Build one deployable application with one module per bounded context, plus a small `identity` module for login. Each module owns its domain model, its database schema and its API. Modules communicate only through domain events and their `index.ts`, and dependency-cruiser fails the check when an import crosses a boundary.

## Alternatives

- **Microservices** enforce the same boundaries through the network, at the price of deployment, distributed debugging and versioned contracts. Nothing here needs independent scaling or teams.
- **A layered monolith** is simpler to start, but nothing stops one area from reading the tables of another.

## Consequences

- One process, one database and one repository to run and test.
- Boundaries are real, so a module can become a service without redesigning the domain.
- Modules are deployed and scaled together, and a crash affects all of them.
