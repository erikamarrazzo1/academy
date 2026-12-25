create schema certification;

create table certification.processed_events (
  event_id     uuid primary key,
  processed_at timestamptz not null default now()
);

create table certification.published_courses (
  course_id     uuid not null,
  version       integer not null,
  title         text not null,
  passing_score integer not null,
  max_attempts  integer not null,
  primary key (course_id, version)
);

-- No reference to published_courses: the completion may be received before the publication.
create table certification.course_completions (
  learner_id     uuid not null,
  course_id      uuid not null,
  course_version integer not null,
  completed_at   timestamptz not null,
  primary key (learner_id, course_id, course_version)
);

create table certification.exam_attempts (
  learner_id     uuid not null,
  course_id      uuid not null,
  course_version integer not null,
  number         integer not null,
  score          integer not null,
  passed         boolean not null,
  taken_at       timestamptz not null,
  primary key (learner_id, course_id, course_version, number),
  foreign key (learner_id, course_id, course_version)
    references certification.course_completions (learner_id, course_id, course_version)
);

create table certification.certificates (
  verification_code uuid primary key,
  learner_id        uuid not null,
  course_id         uuid not null,
  course_version    integer not null,
  course_title      text not null,
  issued_at         timestamptz not null,
  unique (learner_id, course_id, course_version),
  foreign key (learner_id, course_id, course_version)
    references certification.course_completions (learner_id, course_id, course_version)
);
