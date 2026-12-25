# 3. Context boundaries

## Context

Enrolling requires the prerequisites of a course, and the exam requires its completion. These facts belong to other contexts.

## Decision

- `catalog` owns what a course is, `enrollments` owns who is studying what, and `certification` owns who has proved it.
- Contexts never query each other. Each one stores a local copy of the facts it needs, taken from events.
- Each context has its own PostgreSQL schema and its own types, even for shared concepts such as `CourseId`.

`enrollments` keeps the modules, lessons and prerequisites of each published version, without titles. `certification` keeps the author, the title, the exam rules and the completions.

## Alternatives

- **Synchronous calls between modules** are always up to date, but every context would depend on the others being available and on their model.
- **Shared tables** are the shortest path and remove the boundary.

## Consequences

- A context can answer every request from its own data.
- Copies are eventually consistent: a course can be enrolled in about a second after it is published.
- Some types look duplicated. They are free to diverge, because each context sees a course differently.
