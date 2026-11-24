# DF Learn — Database Design

## Sprint 8 status

Implemented, indexed and tested models: **User**, **RefreshToken**
(Sprint 2), **Category**, **Course**, **CourseSection**, **Lesson**
(Sprint 3), **Enrollment**, **LessonProgress** (Sprint 4), **Quiz**,
**Question**, **QuizAttempt** (Sprint 5), **AiUsage**,
**LessonSummary** (Sprint 6), **Certificate**, **Notification**
(Sprint 7), **AuditLog** (Sprint 8) — plus the `aiGenerated` /
`aiGeneratedAt` fields on Quiz. A model is added to this document
only when it is implemented, indexed and tested.

## Connection management (implemented)

- Mongoose 8 with `strictQuery: true`.
- `serverSelectionTimeoutMS: 5000` bounds the initial connection wait.
- Connection lifecycle events (`disconnected`, `error`, `reconnected`)
  are logged with the structured logger.
- The connection is attempted in the background at server startup; a
  failure does not crash the process — readiness reports `not_ready`.
- Graceful shutdown disconnects cleanly on SIGTERM/SIGINT.

## Category (Sprint 3)

| Field | Type | Notes |
| ----- | ---- | ----- |
| name | String, required, trim, 2–80 | unique, case-insensitive (collation strength 2) |
| slug | String, required, unique, lowercase, trim | auto-generated from the name; regenerated on rename |
| description | String, optional, trim, ≤500 | |

Indexes: `{ name: 1 }` unique with collation, `{ slug: 1 }` unique.
Admin-managed CRUD only; deletion is refused (409) while any course
references the category.

## Course (Sprint 3)

| Field | Type | Notes |
| ----- | ---- | ----- |
| title | String, required, trim, 3–150 | |
| slug | String, required, lowercase, trim | auto-generated from the title, unique (suffix `-2`, `-3`, …); regenerated only while the course is a draft |
| description | String, required, trim, 10–5000 | |
| thumbnailUrl | String, optional, trim | validated `https` URL; no local file uploads (storage abstraction lands in a later sprint) |
| category | ObjectId → Category, required | |
| instructor | ObjectId → User, required | always the authenticated creator, never client-supplied |
| difficulty | `beginner \| intermediate \| advanced`, default `beginner` | |
| language | String, required, trim, ≤50, default `English` | |
| learningObjectives | String[] | |
| prerequisites | String[] | |
| tags | String[] | |
| price | Number, ≥0, default 0 | 0 = free |
| status | `draft \| submitted \| approved \| published \| archived`, default `draft` | the approval workflow state; see the status machine in api-documentation.md |
| rejectionReason | String, optional, ≤1000 | set by the admin on reject; cleared on any other transition |
| rejectedAt | Date, optional | |

Indexes (all declared with `schema.index()`, no field-level duplicates):
`{ title: 'text', description: 'text' }` (catalog search),
`{ slug: 1 }` unique, `{ status: 1, createdAt: -1 }`,
`{ category: 1, status: 1 }`, `{ difficulty: 1, status: 1 }`,
`{ instructor: 1, createdAt: -1 }`.

Duration and lesson/section counts are **computed** from real lesson
data at read time (aggregation over the Lesson collection), never stored
on the course — there is no `duration` field to go stale.

## CourseSection (Sprint 3)

| Field | Type | Notes |
| ----- | ---- | ----- |
| course | ObjectId → Course, required | |
| title | String, required, trim, 2–150 | |
| order | Number, required, ≥0 | 0-based, dense position inside the course |

Indexes: `{ course: 1, order: 1 }` unique — the unique order is what
forces reorders to be applied in two phases (temporary high orders,
then final orders) so a swap never collides mid-write.

## Lesson (Sprint 3)

Lessons reference sections — they are **not** embedded arrays, so a
course's document never grows unboundedly.

| Field | Type | Notes |
| ----- | ---- | ----- |
| course | ObjectId → Course, required | denormalised for course-wide lookups and cascades |
| section | ObjectId → CourseSection, required | |
| title | String, required, trim, 2–150 | |
| description | String, optional, trim, ≤1000 | |
| type | `video \| text \| resource \| external`, required | |
| content | String, required | text body for `text` lessons; `https` URL otherwise — video URLs restricted to the YouTube/Vimeo allowlist (see api-documentation.md) |
| durationSeconds | Number, required, 0–86400 | video runtime or estimated reading time |
| order | Number, required, ≥0 | 0-based, dense position inside the section |

Indexes: `{ section: 1, order: 1 }` unique, `{ course: 1 }`.

## Enrollment (Sprint 4)

| Field | Type | Notes |
| ----- | ---- | ----- |
| student | ObjectId → User, required | always the authenticated student, never client-supplied |
| course | ObjectId → Course, required | only published courses accept enrollments |
| status | `active \| withdrawn \| completed`, default `active` | `completed` is derived server-side when every lesson is completed; `withdrawn` revokes content access; re-enroll reactivates the same record |
| enrolledAt | Date, required | reset on re-enrollment after withdrawal |

Indexes: `{ student: 1, course: 1 }` unique — duplicate enrollment is
impossible at the database level; `{ student: 1, enrolledAt: -1 }`,
`{ course: 1, enrolledAt: -1 }`. The collection name is `enrollments`,
which is what the course-delete guard counts (deletion is refused
with 409 while any enrollment row exists, including withdrawn ones).

## LessonProgress (Sprint 4)

One row per enrollment per lesson; rows are created lazily on the
first progress update (a lesson with no row is `not_started`).

| Field | Type | Notes |
| ----- | ---- | ----- |
| enrollment | ObjectId → Enrollment, required | |
| lesson | ObjectId → Lesson, required | |
| status | `not_started \| in_progress \| completed`, default `not_started` | |
| completedAt | Date, optional | set on completion, cleared when un-completed |
| lastPositionSeconds | Number, required, 0–86400, default 0 | video resume point |

Indexes: `{ enrollment: 1, lesson: 1 }` unique, `{ enrollment: 1 }`.
Progress rows are deleted with their lesson (lesson/section delete
cleanup). Progress percentage is computed at read time
(completed / total lessons), never stored.

## Quiz (Sprint 5)

| Field | Type | Notes |
| ----- | ---- | ----- |
| `course` | ObjectId → Course | required |
| `lesson` | ObjectId → Lesson, default null | optional; when set, the lesson must belong to the same course (course-level quiz when null) |
| `title` | String | required, 3–150 chars |
| `description` | String | optional, max 1000 chars |
| `timeLimitMinutes` | Number \| null | optional, 1–600; null = untimed |
| `passingScorePercent` | Number, default 70 | 0–100 |
| `maxAttempts` | Number \| null | optional, 1–100; null = unlimited |
| `shuffleQuestions` | Boolean, default false | applied at attempt start, snapshotted in the attempt |
| `shuffleAnswers` | Boolean, default false | applied at attempt start, snapshotted in the attempt |
| `status` | String enum `draft \| published`, default `draft` | only published quizzes are attemptable |
| `aiGenerated` | Boolean, default false | **(Sprint 6)** true when the quiz was generated by AI — shown as a badge in the quiz builder |
| `aiGeneratedAt` | Date \| null | **(Sprint 6)** when the AI generation happened (null for instructor-written quizzes) |
| `questionCount` | Number, default 0 | denormalized; maintained by question add/delete |

Indexes: `{ course: 1, lesson: 1 }`, `{ course: 1, status: 1 }`.
Publishing requires at least one question. Deleting a course deletes
its quizzes (plus their questions and attempts) in the same
transaction; deleting a quiz deletes its questions and attempts.

## Question (Sprint 5)

| Field | Type | Notes |
| ----- | ---- | ----- |
| `quiz` | ObjectId → Quiz | required |
| `type` | String enum `multiple_choice \| multiple_select \| true_false \| short_answer` | required; changing it clears the old type's answer fields |
| `questionText` | String | required, 3–2000 chars |
| `options` | Array of `{ text }` | 2–6 for MCQ, 2–8 for multi-select, exactly `True`/`False` for true/false (forced), empty for short answer |
| `correctOptionIndex` | Number | MCQ only |
| `correctOptionIndexes` | Number[] | multi-select only, unique, 1–8 entries |
| `correctBoolean` | Boolean | true/false only |
| `correctAnswerText` | String | short answer only |
| `acceptedKeywords` | String[] | short answer only; lowercase, trimmed |
| `points` | Number, default 1 | 1–100 |
| `explanation` | String | optional, shown after submission in review |
| `order` | Number, default 0 | question order inside the quiz |

Indexes: `{ quiz: 1, order: 1 }`. Reorder uses the same two-phase
pattern as lessons (write to a scratch range, then write the final
order) so the `{ quiz, order }` uniqueness is never violated
mid-reorder. Correct answers are stripped from every student-facing
response before submission (see `docs/api-documentation.md`).

## QuizAttempt (Sprint 5)

| Field | Type | Notes |
| ----- | ---- | ----- |
| `quiz` | ObjectId → Quiz | required |
| `student` | ObjectId → User | required |
| `status` | String enum `in_progress \| submitted \| expired \| abandoned` | required |
| `questionOrder` | ObjectId[] | display order of questions, snapshotted at start |
| `optionOrders` | Map<questionId, Number[]> | per-question display order (`order[display] = original`), snapshotted at start |
| `answers` | Array of `{ question, selectedAnswer }` | `selectedAnswer`: option index \| index array \| boolean \| text, in display space |
| `score` | Number, default 0 | points earned (server-computed on submit) |
| `totalPoints` | Number | frozen at attempt start so later question edits cannot change it |
| `percentage` | Number, default 0 | rounded to the nearest whole number |
| `passed` | Boolean, default false | `percentage >= passingScorePercent` |
| `startedAt` | Date | required |
| `submittedAt` | Date | set on submit/expire |
| `timeSpentSeconds` | Number | computed at close (deadline when expired without submission) |

Indexes: `{ quiz: 1, student: 1 }`, `{ student: 1, startedAt: -1 }`,
and a partial unique index `{ quiz: 1, student: 1 }` with
`partialFilterExpression: { status: 'in_progress' }` — one live attempt
per student per quiz, enforced at the database level. Answers are
mapped display → original through the snapshot at scoring time, so
shuffle settings cannot leak or break scoring.

## AiUsage (Sprint 6)

One row per successful AI provider call — append-only, never updated.

| Field | Type | Notes |
| ----- | ---- | ----- |
| `user` | ObjectId → User | required; whose request it was |
| `feature` | String enum `quiz_generation \| lesson_summary \| assistant_chat` | required |
| `tokensUsed` | Number \| null | from the provider's `usageMetadata` when available, else null — never fabricated |

Indexes: `{ user: 1, feature: 1, createdAt: -1 }` (rate-limit window
queries), `{ feature: 1, createdAt: -1 }` (admin aggregates).
Rate-limit windows are computed from `createdAt` (1-hour sliding
window); `requestCount` appears only in grouped summaries, never on
the row.

## LessonSummary (Sprint 6)

One cached summary per lesson (unique on `lesson`).

| Field | Type | Notes |
| ----- | ---- | ----- |
| `lesson` | ObjectId → Lesson | required, unique |
| `course` | ObjectId → Course | required |
| `summary` | String | required, max 5000 chars |
| `source` | String enum `lesson-text \| title-and-description` | text lessons use their full text; video lessons have no transcript, so title + description only |
| `provider` | String | e.g. `gemini`, `stub` |
| `providerModel` | String | e.g. `gemini-3.5-flash-lite` (named `providerModel`, not `model`, because Mongoose documents already have a `model` method) |
| `generatedAt` | Date | required; a repeat POST returns the cached row instead of re-calling the provider |

Indexes: `{ lesson: 1 }` unique, `{ course: 1, generatedAt: -1 }`.

## Certificate (Sprint 7)

One certificate per enrollment (unique on `enrollment`). Issued
automatically when the enrollment flips to `completed`; never for a
merely enrolled student.

| Field | Type | Notes |
| ----- | ---- | ----- |
| `certificateId` | String | required, unique; `DFL-` + 8 chars from the unambiguous alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (crypto.randomBytes, ~41 bits entropy) |
| `student` | ObjectId → User | required |
| `course` | ObjectId → Course | required |
| `enrollment` | ObjectId → Enrollment | required, unique — one certificate per enrollment |
| `issuedAt` | Date | required, defaults to now |
| `certificatePath` | String | required; path relative to `CERTIFICATE_STORAGE_PATH` (default `backend/data/certificates/`) |
| `verificationCode` | String | required, unique; a second unguessable token (12 hex chars) for future signed verification |

Indexes: `{ certificateId: 1 }` unique, `{ verificationCode: 1 }`
unique, `{ enrollment: 1 }` unique, `{ student: 1, issuedAt: -1 }`
(my-certificates list).

## Notification (Sprint 7)

One row per in-app notification event. In-app only — no email is
sent in this sprint.

| Field | Type | Notes |
| ----- | ---- | ----- |
| `user` | ObjectId → User | required; the recipient |
| `type` | String enum `course_approved \| course_rejected \| course_published \| enrollment_confirmed \| enrollment_new \| quiz_passed \| quiz_failed \| certificate_issued` | required |
| `title` | String | required, max 200 chars |
| `message` | String | required, max 1000 chars |
| `courseId` | ObjectId → Course | optional, related entity |
| `quizId` | ObjectId → Quiz | optional, related entity |
| `certificateId` | String | optional; the certificate's public id (not an ObjectId — certificates are looked up by `certificateId`) |
| `enrollmentId` | ObjectId → Enrollment | optional, related entity |
| `read` | Boolean | required, default `false` |

Indexes: `{ user: 1, createdAt: -1 }` (list, newest first),
`{ user: 1, read: 1, createdAt: -1 }` (unread count). Rows are
capped at 200 per user inside the service (oldest read rows are
deleted first) so the collection cannot grow without bound.

## AuditLog (Sprint 8)

One row per admin action. Append-only by design: the model has no
update path, no update/delete endpoints exist, and `updatedAt` is
not tracked (timestamps are `createdAt` only).

| Field | Type | Notes |
| ----- | ---- | ----- |
| `actor` | ObjectId → User | required; the admin who acted |
| `action` | String enum `course.approved \| course.rejected \| user.role_changed \| user.suspended \| user.reactivated` | required; the action vocabulary is closed — new admin actions extend this enum |
| `targetType` | String enum `course \| user` | required |
| `targetId` | String | required; the target's id as a string (not an ObjectId — the log must survive the target being deleted) |
| `details` | Mixed object | required, default `{}`; small JSON payload, e.g. `{ previousRole, newRole }` or `{ previousStatus, newStatus }` |
| `createdAt` | Date | required, defaults to now |

Indexes: `{ createdAt: -1 }` (newest-first list), `{ actor: 1,
createdAt: -1 }` (filter by actor), `{ action: 1, createdAt: -1 }`
(filter by action), `{ targetType: 1, targetId: 1, createdAt: -1 }`
(filter by target).

Scope: admin actions only (course approve/reject, user role and
status changes). Certificate issuance is not audited — it is a
system event, and the Certificate model is its trail. Student and
instructor actions are not audited.

## Analytics aggregation notes (Sprint 8)

No analytics number is stored or hardcoded; every figure is
computed at request time from the live collections with MongoDB
aggregation pipelines:

- **Overview** — `$group` by role (users), by status (courses),
  by status (enrollments); `$match` + `$count` for certificates;
  a conditional `$group` for quiz attempts (submitted vs passed,
  `$avg` percentage); a `$group` by feature for AI usage. Buckets
  with no rows are filled in code (e.g. every course status is
  always present, even at 0).
- **Trends** — one `$group` per day per collection (`$dateToString
  '%Y-%m-%d'` on `createdAt`; completed enrollments group on
  `updatedAt`), then the service zero-fills the requested window so
  every day in the range appears exactly once.
- **Per-course engagement** (shared by the admin course list and
  instructor analytics) — a single helper aggregates enrollments
  (active/completed counts) and quiz attempts (weighted average
  percentage across the course's quizzes) for many courses at once,
  so the admin list does not run one query per course.
- **Instructor course detail** — per-lesson completion comes from
  a `$group` on `LessonProgress` (completed rows per lesson, scoped
  to the course's active/completed enrollments); per-question rates
  reuse the Sprint 5 attempt statistics (`countAnswersByQuestion`
  + `countCorrectAnswersByQuestion`).
- **Pass rate / average** — `Math.round` to whole percents;
  `null` when there is nothing to rate (no submitted attempts, no
  enrollments), so callers can tell "no data" from "0%".

## Planned models (brief §7)

| Model | Purpose | Key relations |
| ----- | ------- | ------------- |
| User | Accounts, roles (student/instructor/admin), status | — |
| Course | Course metadata, lifecycle (draft → review → approved → published) | instructor → User, category |
| CourseSection | Curriculum sections/modules, ordered | course → Course |
| Lesson | Lessons (video/text/resource), ordered | section → CourseSection |
| Enrollment | Student ↔ course, unique pair, status, progress — **implemented (Sprint 4)** | student → User, course → Course |
| LessonProgress | Per-lesson completion per student — **implemented (Sprint 4)** | enrollment → Enrollment, lesson → Lesson |
| Quiz | Quiz config (time limit, passing score, attempts) — **implemented (Sprint 5)** | course/lesson |
| Question | Quiz questions (MCQ, multi-select, true/false, short answer) — **implemented (Sprint 5)** | quiz → Quiz |
| QuizAttempt | Attempts, answers, server-calculated score — **implemented (Sprint 5)** | student → User, quiz → Quiz |
| Assignment | Instructor assignments (Sprint 5+) | course → Course |
| Certificate | Issued certificates, unique ID, verification — **implemented (Sprint 7)** | student → User, course → Course |
| Review | Course ratings/reviews (only real, user-written) | student → User, course → Course |
| Notification | In-app notifications, read/unread — **implemented (Sprint 7)** | user → User |
| AIUsage | Per-user AI request counts and quotas — **implemented (Sprint 6)** | user → User |
| LessonSummary | Cached AI lesson summary, one per lesson — **implemented (Sprint 6)** | lesson → Lesson, course → Course |
| AuditLog | Sensitive-action audit trail (admin) — **implemented (Sprint 8)** | actor → User |

The first eleven rows are implemented (see the sections above); the rest
are planned for later sprints.

## Design rules (apply to every model)

- Proper references (`ObjectId` + `ref`), required fields, validation.
- `timestamps: true` on every model.
- Unique constraints where duplicates must be impossible at the database
  level (e.g. one enrollment per student per course; one certificate ID).
- Indexes for frequently queried fields and for pagination (created via
  the schema, verified in tests).
- Transactions where several writes must succeed or fail together
  (e.g. enrollment + initial progress records).
- No unbounded document growth; no large files embedded in documents
  (uploads go to the storage abstraction, only metadata in MongoDB).
