create schema enrollments;

create table enrollments.outbox (
  position     bigint generated always as identity primary key,
  event_id     uuid not null unique,
  type         text not null,
  payload      jsonb not null,
  occurred_at  timestamptz not null,
  published_at timestamptz
);

create index outbox_unpublished on enrollments.outbox (position) where published_at is null;

create table enrollments.processed_events (
  event_id     uuid primary key,
  processed_at timestamptz not null default now()
);

create table enrollments.published_courses (
  course_id     uuid not null,
  version       integer not null,
  modules       jsonb not null,
  prerequisites jsonb not null,
  primary key (course_id, version)
);

create table enrollments.enrollments (
  id             uuid primary key,
  learner_id     uuid not null,
  course_id      uuid not null,
  course_version integer not null,
  completed_at   timestamptz,
  unique (learner_id, course_id, course_version),
  foreign key (course_id, course_version)
    references enrollments.published_courses (course_id, version)
);

create table enrollments.completed_lessons (
  enrollment_id uuid not null references enrollments.enrollments (id),
  lesson_id     uuid not null,
  primary key (enrollment_id, lesson_id)
);
