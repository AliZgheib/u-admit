# System flow

How UAdmit is put together and how data moves through it. For the review process as staff see it, read [process-flow.md](process-flow.md).

- [Parts](#parts)
- [Sign-in and the university filter](#sign-in-and-the-university-filter)
- [Uploading and reading a document](#uploading-and-reading-a-document)
- [Evaluating an application](#evaluating-an-application)
- [Program settings and versions](#program-settings-and-versions)
- [Data model](#data-model)
- [API](#api)
- [Overview numbers](#overview-numbers)

## Parts

```mermaid
flowchart LR
  staff(["Staff<br/>admin or member"])

  subgraph web ["frontend/ (Next.js)"]
    pages["Pages: Overview, Applications,<br/>application steps, Programs, Team"]
    client["lib/api.ts<br/>adds the session token"]
  end

  subgraph server ["backend/ (Express)"]
    auth["auth.ts<br/>user, university, role"]
    routes["routes.ts<br/>staff API under /api/v1"]
    scope["scope.ts<br/>university filter"]
    reader["extract.ts<br/>document reader"]
    names["names.ts<br/>name check"]
    rules["rules/evaluate.ts<br/>rules engine"]
  end

  clerk["Clerk<br/>accounts, universities, roles"]
  claude["Anthropic API<br/>Claude"]
  db[("Neon Postgres<br/>through Drizzle")]

  staff --> pages
  pages -.->|"sign-in, Team page"| clerk
  pages --> client
  client -->|"HTTPS with a Bearer token"| auth
  auth -.->|"checks the token"| clerk
  auth --> routes
  routes --> scope
  scope -->|"lookups"| db
  routes -->|"writes"| db
  routes --> reader
  reader -->|"file and instructions"| claude
  routes --> names
  routes --> rules
```

| Part | Code | Job |
|---|---|---|
| Frontend | `frontend/` | Next.js pages for staff. `proxy.ts` sends anyone who is not signed in to the sign-in page. `lib/api.ts` adds the Clerk session token to every API call. |
| Staff API | `backend/src/server.ts`, `backend/src/routes.ts` | Express routes under `/api/v1`. Every route needs a signed-in user with an active university. |
| Sign-in and roles | `backend/src/auth.ts`, Clerk | Clerk holds the accounts, the universities (organizations) and the roles. The API takes the user, the university and the role from the session token. |
| University filter | `backend/src/scope.ts` | Every lookup of a program, application, document or evaluation is limited to the user's university. |
| Document reader | `backend/src/extract.ts`, Anthropic API | Sends a transcript, English test report or degree certificate to Claude and gets back the values it states, in a fixed shape. |
| Name check | `backend/src/names.ts` | Compares the name on a document with the applicant's name. |
| Rules engine | `backend/src/rules/evaluate.ts` | Compares the facts with the program settings. Plain functions: no database, no network, no AI. |
| Program settings | `backend/src/config/program-config.ts` | The settings schema, the Master of Applied Computing defaults, and `readConfig`. |
| Database | `backend/src/db/`, Neon Postgres | Programs, applications, files, evaluations, decisions, reviewer answers and the audit log, through Drizzle. |

## Sign-in and the university filter

Each university is a Clerk organization. The API trusts only the session token, which carries the user, the university they are working in and their role there.

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant C as Clerk
  participant A as Express API
  participant D as Postgres

  B->>C: getToken()
  C-->>B: session token with the user, active university and role
  B->>A: request to /api/v1/... with the Bearer token
  A->>A: clerkMiddleware checks the token
  alt no signed-in user
    A-->>B: 401 Sign in required
  else no active university
    A-->>B: 403 Choose a university first
  else signed in with a university
    A->>A: requireStaff sets the actor: user id, university id, admin or member
    opt admin-only route
      A->>A: requireAdmin, a member gets 403 Admin only
    end
    A->>D: look up the record by id and by the university of its program
    alt the record is in this university
      D-->>A: row
      A-->>B: 200 with JSON
    else another university, or no such record
      D-->>A: no row
      A-->>B: 404 Not found
    end
  end
```

- An organization admin (`org:admin`) is an **admin**. Any other role is a **member**.
- Admin-only routes: adding, changing or deleting a program, and deleting an application. A member gets `403 Admin only`.
- A program stores its university in `org_id`. Applications, documents and evaluations are reached through their program, so every lookup joins up to `programs.org_id`.
- A record from another university comes back exactly like one that does not exist (`404`). A route cannot tell the two apart, so it cannot leak another university's data. `npm run test:scope` checks this against the database.
- Every change except a Yes or No answer writes a row to `audit_log`: who, what, which record and when.

## Uploading and reading a document

```mermaid
sequenceDiagram
  autonumber
  actor S as Staff
  participant F as Documents step
  participant A as Express API
  participant D as Postgres
  participant M as Claude

  S->>F: choose the type and the file, then Upload
  F->>A: POST /applications/:id/documents (multipart: docType, file)
  A->>A: one file, at most 4 MB, PDF, PNG, JPEG or WEBP
  A->>D: insert into documents, the file as base64
  A-->>F: 201 with the document row
  opt transcript, English test or degree certificate
    F->>A: POST /documents/:id/extract
    A->>M: the file, the rules, the task for this type and the output shape
    M-->>A: the values the document states and the name on it
    A->>D: save the reading on the document, confirmed = false
    A-->>F: the reading and the name check
    opt the form has values for this that came from elsewhere
      F->>S: Replace the values?
      S-->>F: Replace or Cancel
    end
    F->>A: PUT /applications/:id/facts with the values and their source file
    F->>A: POST /documents/:id/confirm (confirmed true)
  end
  F-->>S: The values are in the form. Check them on the next step.
```

**Upload checks.** One file per request, at most 4 MB (Vercel limits a request body to about 4.5 MB), and only PDF, PNG, JPEG or WEBP. The file is stored as base64 in `documents.content_b64`, and `storage_key` is `postgres` until a file bucket is added. Lists never return the file content.

**What is read.** Only transcripts, English test reports and degree certificates. The model (`claude-opus-5-5`) is told to copy values exactly as written, to use null for anything not stated, and not to judge the applicant. Its answer must fit a fixed schema:

| Document | Values |
|---|---|
| Transcript | the overall average and its scale (percent, or GPA out of 4.0); every course attempt with code, title, percent, status (completed, failed, withdrawn, in progress), term, credits and year of study |
| English test report | the test (IELTS, TOEFL on the 0 to 120 or the 1 to 6 scale, Duolingo, Pearson), overall score, the four parts when listed (never Duolingo's subscores), test date |
| Degree certificate | title, field, and only when stated: program length, level (bachelor's, master's, doctorate), country, date awarded |
| All three | the name the document was issued to |

**From reading to facts.** The reading is saved on the document (`extracted`). The frontend then turns it into facts, remembers which file each part came from (`sourceDocId`), saves the facts and marks the document `confirmed`. `confirmed` means the reading was added to the form, not that someone checked it. Staff check the values on the Applicant facts step.

**Replacing values.** Before transcript or degree values replace values that did not come from the same file, the frontend asks. An English result is added next to any others. A reading with no test date is not added, and staff type that result in.

**Removing a file** also removes the facts that came from it: the transcript, the degree, or that English result.

**Errors.** Reading not set up on the server, or the API key rejected: `503`. Rate limited: `429`. The model declines, runs out of room, its answer does not fit the schema, or the file cannot be read: `422`. The upload is kept either way. Staff can choose **Read with AI** again or type the facts.

## Evaluating an application

```mermaid
flowchart TD
  go(["Save and evaluate"]) --> put["PUT /applications/:id/facts<br/>checked against facts-schema.ts"]
  put --> post["POST /applications/:id/evaluate"]
  post --> load["Find the application and its program<br/>in the user's university"]
  load --> cfg["Program settings<br/>readConfig fills in newer settings"]
  load --> stored["Stored facts"]
  stored --> eff["effectiveFacts adds what the uploads say:<br/>documents received, letter count,<br/>name on each read file, intake,<br/>statement present"]
  cfg --> run["evaluate(settings, facts, today)<br/>plain functions, no database"]
  eff --> run
  run --> res["One result per check:<br/>rule, value found, notes, status"]
  res --> keep[("evaluations row<br/>result, settings snapshot and version,<br/>facts snapshot")]
  keep --> draft{"Status is draft?"}
  draft -->|yes| review["Status becomes in_review"]
  draft -->|no| same["Status stays as it is"]
  review --> log["audit_log: application.evaluate"]
  same --> log
```

Before the rules run, the server adds to the stored facts what the uploads say (`effectiveFacts` in `routes.ts`). Staff never type these in:

| Fact | Comes from |
|---|---|
| Documents received | the types of the uploaded files |
| Reference letters | one per uploaded reference letter |
| Name on each document | the name check of every file that was read |
| Intake | the application |
| Statement | present only when a statement file was uploaded. The word count is what staff typed |

The rules engine runs these checks, in this order:

| Check | Appears met when | Settings |
|---|---|---|
| Documents, one row per type | a file of each required type was uploaded. An optional type is listed only when present. The English test becomes optional when the applicant is exempt | `documents` |
| Name on documents | the name on every read file matches the applicant. Shown only when at least one file was read | none |
| Statement of interest | a statement was uploaded and, when a minimum is set, its word count reaches it | `statement` |
| Degree | the field contains one of the related fields, the program length reaches the minimum, and the level reaches the minimum level when one is set | `degree` |
| Academic average | the overall average reaches the minimum (as a percentage, or as the GPA equivalent), or the average over the program's final years (`lastYears`) reaches its own minimum. Either average is computed from the course grades when it is not stated or typed in | `average` |
| Subject grades | no more than the allowed number of grades below the threshold, in courses whose code starts with a main-subject prefix. The retake policy picks which attempt counts | `csGrades` |
| Backlogs | no more than the allowed number of main-subject courses whose last graded attempt is a fail. Skipped when not set | `backlogs` |
| Core courses | every category found has a grade at or above the minimum, and no more than the allowed number of categories have no course. A category matches the latest course whose title contains one of its keywords | `coreCourses` |
| English proficiency | an accepted test is recent enough (at the start of the term, when the program asks for that), reaches the overall minimum, has no part below the part minimum and no more parts at that minimum than allowed. Or the applicant is exempt after a recent degree from a listed country | `english`, `termStartMonth` |
| Reference letters | at least the minimum number of letters was uploaded | `letters` |

Each result has a status:

| Status | On screen | Meaning |
|---|---|---|
| `met` | Appears met | the facts meet the setting |
| `concern` | Needs review | the facts may not meet the setting |
| `unclear` | Needs review | something was found, but a person has to supply or confirm a piece, such as a degree with no stated length or a missing intake |
| `missing` | Not found | there was nothing to check |

The summary counts required results only, so an optional document never changes it.

The evaluation is stored with the result, the settings it used (`config_snapshot`, `program_version`) and the facts it used (`facts_snapshot`). A result can be reproduced, and a changed application can be compared with its earlier evaluations. The first evaluation moves the application from draft to in review.

## Program settings and versions

- `programs.config` holds a program's settings as JSON. The rules engine reads nothing else, so changing a requirement needs no code change.
- `PUT /programs/:id` checks the settings against the schema in `program-config.ts`, saves them and adds one to `programs.version`. New evaluations use the new settings. Earlier evaluations keep theirs.
- `readConfig` reads saved settings through the same schema. A setting added after a program was saved gets its default, and each default keeps the old behaviour. For a program saved before these settings existed, Pearson is not accepted, backlogs are not checked and English results are measured to today. A saved program only changes when an admin changes it.
- A new program copies the settings of an existing one (the Programs page copies the first program in the list). The first program of a university starts from `NEW_PROGRAM_CONFIG`, which asks for nothing until an admin turns settings on.

## Data model

```mermaid
erDiagram
  PROGRAMS ||--o{ APPLICATIONS : "has"
  APPLICATIONS ||--o{ DOCUMENTS : "has"
  APPLICATIONS ||--o{ EVALUATIONS : "has"
  APPLICATIONS ||--o{ DECISIONS : "has"
  EVALUATIONS |o--o{ DECISIONS : "seen when deciding"
  EVALUATIONS ||--o{ REVIEWER_FEEDBACK : "has"

  PROGRAMS {
    uuid id PK
    text org_id "Clerk organization (university)"
    text name
    jsonb config "the program settings"
    int version "goes up by one on every save"
    text updated_by
    timestamptz created_at
    timestamptz updated_at
  }
  APPLICATIONS {
    uuid id PK
    uuid program_id FK
    text applicant_name
    text intake "such as Fall 2027"
    text status "draft, in_review or decided"
    jsonb facts "what staff confirmed"
    text created_by
    timestamptz created_at
    timestamptz updated_at
  }
  DOCUMENTS {
    uuid id PK
    uuid application_id FK
    text type
    text filename
    text storage_key "postgres for now"
    text content_b64 "the file"
    text content_type
    int size_bytes
    jsonb extracted "what the reader found"
    boolean confirmed "reading added to the form"
    text uploaded_by
    timestamptz uploaded_at
  }
  EVALUATIONS {
    uuid id PK
    uuid application_id FK
    int program_version
    jsonb config_snapshot
    jsonb facts_snapshot
    jsonb result
    text created_by
    timestamptz created_at
  }
  DECISIONS {
    uuid id PK
    uuid application_id FK
    uuid evaluation_id FK "may be empty"
    text outcome
    text note
    text decided_by
    timestamptz decided_at
  }
  REVIEWER_FEEDBACK {
    uuid id PK
    uuid evaluation_id FK
    text rule_id
    boolean agreed
    text given_by
    timestamptz given_at
  }
  AUDIT_LOG {
    bigserial id PK
    timestamptz at
    text actor
    text action
    text entity
    text entity_id
    jsonb detail
  }
```

- Staff accounts are not stored. Columns such as `created_by` and `decided_by` hold the Clerk user id.
- `applications.facts` has the shape of `Facts` in `backend/src/rules/types.ts` and is checked by `facts-schema.ts` on every save.
- Deleting an application deletes its decisions first, because a decision can point at an evaluation, then the application. Its documents, evaluations and reviewer answers go with it (`on delete cascade`). The audit log keeps who deleted it and its status.
- A program with applications cannot be deleted (`409`).
- Migrations are in `backend/drizzle/`. After changing `schema.ts`, run `npm run db:generate`, then `npm run db:migrate`.

## API

Every route below is under `/api/v1` and needs a signed-in user with an active university. "Staff" means an admin or a member.

| Method and path | Who | What it does | Audit action |
|---|---|---|---|
| `GET /me` | staff | the user id, university and role | |
| `GET /programs` | staff | the university's programs with their settings | |
| `POST /programs` | admin | adds a program, copying `copyFromId` or the defaults | `program.create` |
| `PUT /programs/:id` | admin | replaces the settings and raises the version | `program.update` |
| `DELETE /programs/:id` | admin | deletes a program that has no applications | `program.delete` |
| `GET /applications` | staff | the list, with each one's latest evaluation summary | |
| `POST /applications` | staff | creates an application: name, program, intake such as `Fall 2027` | `application.create` |
| `GET /applications/:id` | staff | the application, its program's document settings, evaluations and decisions | |
| `PUT /applications/:id/facts` | staff | replaces the facts | `application.facts` |
| `POST /applications/:id/evaluate` | staff | runs the rules and keeps the result | `application.evaluate` |
| `POST /applications/:id/decision` | staff | records an outcome and sets the status to decided | `application.decision` |
| `DELETE /applications/:id` | admin | deletes the application and everything under it | `application.delete` |
| `GET /applications/:id/documents` | staff | the files, without their content, with the name check | |
| `POST /applications/:id/documents` | staff | uploads a file (multipart: `docType`, `file`) | `document.upload` |
| `GET /documents/:id/file` | staff | the file itself | |
| `POST /documents/:id/extract` | staff | reads the file with Claude | `document.extract` |
| `POST /documents/:id/confirm` | staff | marks the reading as added to the form, or not | `document.apply`, `document.unapply` |
| `DELETE /documents/:id` | staff | deletes the file and the facts taken from it | `document.delete` |
| `POST /evaluations/:id/feedback` | staff | stores a Yes or No on one check | |
| `GET /analytics` | staff | the numbers on the Overview page | |

`server.ts` also serves `GET /api/health` and the first text-only prototype: `GET /api/samples`, `POST /api/analyze` and `GET`/`POST /api/decision` (code in `src/lib/` and `src/data/`). These routes are not behind sign-in, and the frontend does not call them. `POST /api/decision` writes to `backend/data/decisions.json`.

## Overview numbers

`GET /analytics` counts over the university's applications:

- applications by status
- decisions: the latest decision of each application, by outcome
- most flagged: in each application's latest evaluation, the required checks that are not met, split into needs review and not found
- reviewer agreement: Yes answers divided by all answers. Each click on Yes or No is stored as a new answer, so a changed answer counts twice, and answers on earlier evaluations count too.
