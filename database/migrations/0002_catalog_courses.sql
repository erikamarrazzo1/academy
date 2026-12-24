create table catalog.courses (
  id        uuid primary key,
  author_id uuid not null
);

create table catalog.course_versions (
  course_id    uuid not null references catalog.courses (id),
  number       integer not null check (number > 0),
  content      jsonb not null,
  published_at timestamptz,
  primary key (course_id, number)
);

create unique index course_versions_single_draft
  on catalog.course_versions (course_id) where published_at is null;

create table catalog.course_prerequisites (
  course_id       uuid not null,
  version         integer not null,
  prerequisite_id uuid not null references catalog.courses (id),
  primary key (course_id, version, prerequisite_id),
  foreign key (course_id, version) references catalog.course_versions (course_id, number)
);
