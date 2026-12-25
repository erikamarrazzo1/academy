# 4. Course versioning

## Context

Teachers improve courses while learners are studying them. An edit must not move lessons under a learner or change what a certificate attests.

## Decision

- A course has numbered versions and at most one draft. Publishing freezes the draft, and the next edit creates a new one.
- An enrollment, its exam attempts and its certificate refer to one version. New enrollments use the latest version.
- Prerequisites refer to a course, not to a version: completing any version satisfies them.
- The certificate copies the course title when it is issued.

## Alternatives

- **Editing in place** is simpler, but changes the content and the progress of current learners.
- **Migrating learners to the new version** needs rules to map old progress to new lessons.
- **Prerequisites on a version** would invalidate completed courses at every new edition.

## Consequences

- Published content can be copied to other contexts safely, because it never changes.
- Learners finish the version they started. Enrolling in a newer one starts from zero.
- Cycle checks consider both the published version and the draft, since both can bind learners.
