alter table identity.users
  add column role text not null default 'learner' check (role in ('teacher', 'learner'));

alter table identity.users alter column role drop default;
