![UAdmit, University Admission Made Easy](frontend/public/logo-full.svg)

A prototype that pre-screens a university application against the program's public admission requirements (here, the Master of Applied Computing at the University of Windsor). Staff upload the applicant's documents, and the tool reads the transcript, English test result and degree certificate. For each requirement it then shows whether it appears met, needs review, or was not found, and why. The tool never admits or rejects. The reviewer decides.

**Scope.** Public criteria only. Internal criteria, such as adjusting grades for the applicant's home country or university, are not covered. This is a course prototype, not a system approved for university use. Any university use would need a formal approval process.

**An AI model (Claude) does the reading. The values it reads go into a form for staff to check and correct before they evaluate. The checks themselves are rule-based. The tool makes no accuracy or speed claim until it is measured.**

## Documentation

- [System flow](docs/system-flow.md): the parts, how each request is kept to one university, how a document is read, how an evaluation runs, the data model and the API.
- [Process flow](docs/process-flow.md): who does what, from setting up a university to recording a decision.
- [Programs](docs/programs.md): each Computer Science program's published admission requirements, where they come from, and the setting that checks each one.

## Layout

```text
backend/                Node, Express and TypeScript
  src/server.ts         the app: CORS, JSON body, sign-in required on /api/v1
  src/routes.ts         the staff API under /api/v1
  src/auth.ts           the signed-in user, their university and role (Clerk)
  src/scope.ts          record lookups, always limited to the user's university
  src/extract.ts        reads an uploaded document with Claude
  src/names.ts          compares the name on a document with the applicant
  src/rules/            the rules engine and its tests
  src/config/           program settings: schema and defaults
  src/db/               database schema and client (Neon Postgres through Drizzle)
  src/lib/, src/data/   the first text-only prototype (/api/analyze), not used by the app
  drizzle/              SQL migrations
frontend/               Next.js (App Router) and TypeScript
  app/(app)/            Overview, Applications, the application steps, Programs, Team
  app/sign-*/           Clerk sign-in and sign-up screens
  components/           top bar, documents step, confirm dialog
  lib/                  API client and shared types
docs/                   system and process flow
```

## How it works

Each university is a Clerk organization. Its programs, applications and documents belong to it, and staff only see their own university's records. A user's role comes from their membership: an organization admin is an **Admin**, any other member is a **Member**. Admins manage programs and the team, and can delete applications. Members work on applications and record decisions. Applicants have no account: staff upload on their behalf.

1. An admin sets what each program asks for on the **Programs** page: documents, minimum average, grades in the main subject, backlogs, core courses, English tests and exemptions, and reference letters. No code change is needed. Each save is a new version of the settings.
2. Staff create an application (program, applicant name, intake) and upload the documents. The tool reads transcripts, English test reports and degree certificates and puts the values into the form.
3. On **Applicant facts**, staff check the values against the documents, correct them, add what the documents do not state, and choose **Save and evaluate**.
4. The rules engine compares the facts with the program settings. Each check shows **Appears met**, **Needs review** or **Not found**, with the rule it applied and what it found.
5. The reviewer answers **Is this right?** Yes or No on each check and records the decision: admit, admit with conditions, request more documents, or do not admit. The tool never decides.
6. Every evaluation keeps the settings and facts it used, so an updated application can be evaluated again and compared.

The **Overview** page counts applications and decisions, shows how often reviewers agreed with the tool, and lists the requirements flagged most often.

## Run

You need Node 22 or newer, a Neon Postgres database, a Clerk application with Organizations turned on, and an Anthropic API key to read documents.

Copy `.env.example` to `.env` (backend) and `.env.local` (frontend) and fill them in (see [Environment](#environment)). In the Clerk dashboard, create an organization for the university and add yourself as an admin. Other staff join through an invitation sent from the **Team** page.

Then, in two terminals:

```
cd backend
npm install
npm run db:migrate   # creates the tables
npm test             # rules engine, name matching and demo seed date tests
npm run dev          # http://localhost:4000
```

```
cd frontend
npm install
npm run dev          # http://localhost:3000
```

Sign in, open **Programs** and add the first program. It starts from the Master of Applied Computing defaults in `backend/src/config/program-config.ts`.

## Environment

| Where | Variable | Secret | Purpose |
|---|---|---|---|
| backend | `DATABASE_URL` | yes | pooled Postgres connection |
| backend | `DATABASE_URL_UNPOOLED` | yes | direct connection for migrations |
| backend | `CLERK_PUBLISHABLE_KEY` | no | verify sign-in |
| backend | `CLERK_SECRET_KEY` | yes | verify sign-in |
| backend | `FRONTEND_ORIGIN` | no | allowed browser origin, `http://localhost:3000` by default |
| backend | `ANTHROPIC_API_KEY` | yes | read uploaded documents with Claude. Without it, uploads still work and staff type the facts in |
| backend | `PORT` | no | optional, `4000` by default |
| frontend | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | no | sign-in screens |
| frontend | `CLERK_SECRET_KEY` | yes | page protection on the server |
| frontend | `NEXT_PUBLIC_API_URL` | no | backend address |

Keep secret values only in `backend/.env` and `frontend/.env.local`. Git ignores both files. Never put a key or a connection string in the docs or in a commit.

## Tests

Run these in `backend`:

| Command | What it checks |
|---|---|
| `npm test` | the rules engine, intake parsing, name matching and the demo seed dates (`src/rules/*.test.ts`, `src/names.test.ts` and `src/scripts/*.test.ts`) |
| `npm run test:scope` | that one university cannot see another's records. It runs against the database in `DATABASE_URL`, adds rows for two test organizations and deletes them afterwards |
| `npm run typecheck` | TypeScript types |

## Programs from code

The University of Windsor programs are defined, with a source for each value, in `backend/src/config/uwindsor-programs.ts` (see [Programs](docs/programs.md)). To put them on the site, run these in `backend`:

```
npm run programs:apply -- --org <organization id> --actor <admin user id>           # dry run: lists what would change
npm run programs:apply -- --org <organization id> --actor <admin user id> --write   # saves it
```

Each program is saved the way the Programs page saves it: the settings are checked, the version goes up, the admin is recorded as the one who changed it, and an audit entry keeps the old settings. A program is found by its name, or by a name it had before. Programs the file does not define are left alone. An update stops if someone saved that program after the dry run. The organization id is the university's Clerk organization (`org_...`) and the user id is an admin's Clerk user (`user_...`). It writes to the database in `DATABASE_URL`, so read the dry run first.

## Limits

- Only transcripts, English test reports and degree certificates are read. Other documents are stored and counted, not read. Staff type in the statement word count.
- Reading a document sends the file to the Anthropic API.
- Files are stored in the database, one file of up to 4 MB per upload (PDF, PNG, JPEG or WEBP).
- The average is compared as the transcript states it: a percentage, or a GPA out of 4.0 against an equivalent the admin sets. Other scales are not converted. When the transcript states no average, it is computed from the course grades that have a percentage, and so is the average over the final years from each course's year of study ([method](docs/programs.md#how-averages-are-computed)).
- Main-subject courses are found by their code prefix and core courses by words in their title, so the reviewer confirms both.
- The intake is chosen when the application is created and cannot be changed later.
- A new university starts with no program. The first one an admin adds starts from the Master of Applied Computing defaults.
- The audit log is written but no page shows it yet.
