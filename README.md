![UAdmit, University Admission Made Easy](frontend/public/logo-full.svg)

A prototype that pre-screens a university application against the program's public admission requirements (here, the Master of Applied Computing at the University of Windsor). For each requirement it shows whether it appears met, may not be met, or was not found, and why. The tool never admits or rejects. The reviewer decides.

**Scope.** Public criteria only. Internal criteria, such as adjusting grades for the applicant's home country or university, are not covered. This is a course prototype, not a system approved for university use. Any university use would need a formal approval process.

**The checks are rule-based and make no accuracy or speed claim until they are measured.**

## Layout

- `frontend/`: Next.js (App Router) and TypeScript. Sign-in (Clerk), the applications list, the application page, settings and analytics.
- `backend/`: Node, Express and TypeScript. The staff API under `/api/v1`, the rules engine, and the database (Neon Postgres through Drizzle).

## How it works

Staff upload on behalf of applicants, so there is no applicant account. Each university is a Clerk organization. Its programs, applications and documents belong to it, and staff only see their own university's records. A user's role comes from their membership: an organization admin is an admin, any other member is a reviewer. Admins also change the settings. To add a university, create an organization in Clerk and invite its staff. Isolation is tested with `npm run test:scope` in `backend`.

1. Staff create an application and enter the facts the documents state (degree, transcript courses, English results, letters, statement).
2. The rules engine compares the facts with the program settings and shows, for each requirement, whether it appears met, may not be met, or was not found.
3. The reviewer answers Yes or No on each result and records the decision. The tool never decides.
4. Every evaluation keeps the settings and facts it used, so an updated application can be evaluated again and compared.

Settings (documents required or optional, accepted English tests and minimums, grade rules, core course categories, number of letters) are edited by an admin on the Settings page. No code change is needed.

## Run

Two terminals. Node 22 or newer. Copy `.env.example` to `.env` (backend) and `.env.local` (frontend) and fill them in.

```
cd backend
npm install
npm run db:migrate   # creates the tables
npm test             # rules engine tests
npm run dev          # http://localhost:4000
```

```
cd frontend
npm install
npm run dev          # http://localhost:3000
```

## Environment

| Where | Variable | Purpose |
|---|---|---|
| backend | `DATABASE_URL` | pooled Postgres connection |
| backend | `DATABASE_URL_UNPOOLED` | direct connection for migrations |
| backend | `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | verify sign-in |
| backend | `FRONTEND_ORIGIN` | allowed browser origin |
| frontend | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | sign-in screens |
| frontend | `NEXT_PUBLIC_API_URL` | backend address |

## Limits

Document upload and extraction are not built yet, so facts are entered by hand. The average is compared as the transcript states it (a percentage, or a GPA out of 4.0 with an admin-set equivalent). The program list starts with one program and an admin can add more.
