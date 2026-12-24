create schema catalog;

create table catalog.outbox (
  position     bigint generated always as identity primary key,
  event_id     uuid not null unique,
  type         text not null,
  payload      jsonb not null,
  occurred_at  timestamptz not null,
  published_at timestamptz
);

create index outbox_unpublished on catalog.outbox (position) where published_at is null;

create table catalog.processed_events (
  event_id     uuid primary key,
  processed_at timestamptz not null default now()
);
