alter table certification.published_courses add column author_id uuid;

update certification.published_courses
  set author_id = courses.author_id
  from catalog.courses
  where courses.id = published_courses.course_id;

alter table certification.published_courses alter column author_id set not null;
