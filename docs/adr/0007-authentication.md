# 7. Basic login and short-lived JWT

## Context

The use cases depend on who is acting: only its author edits and grades a course, learners see only their own progress, and nobody can grade their own exam. The API needs to verify the caller without spreading authentication through the domain.

## Decision

- A separate `identity` module owns the users. `POST /login` takes email and password through HTTP Basic authentication and returns a JWT signed with HS256, valid for one hour.
- Passwords are stored as salted scrypt hashes, using the implementation in Node.js.
- Each user has one role, `teacher` or `learner`. It is stored with the user and copied into the token.
- A hook in the HTTP server verifies the token before any route. REST and GraphQL check the role, and the use cases receive only the user id.
- Test users are created by `database/seed.ts`, separate from the migrations, so a real deployment can skip it.

## Alternatives

- **Basic authentication on every request** needs no token, but sends the password each time and pays for a slow hash on every call.
- **Opaque tokens in the database** can be revoked at once, at the cost of a query per request.
- **Several roles per user** would let a teacher also be a learner, with a table that nothing needs yet.
- **An identity provider** such as Keycloak is the production choice, and too heavy for a project that runs locally.

## Consequences

- Verifying a request needs no database access.
- A token stays valid until it expires, even if the user is removed or changes role.
- Ownership rules stay in the contexts: the role says what kind of action is allowed, the context says on what.
- Moving to an identity provider would replace this module, not the contexts.
