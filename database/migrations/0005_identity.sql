create schema identity;

create table identity.users (
  id            uuid primary key,
  email         text not null unique check (email = lower(email)),
  password_hash text not null
);
