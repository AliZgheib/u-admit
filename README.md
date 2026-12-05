# UAdmit

**University Admission Made Easy**

A prototype that pre-screens a university application against the public admission requirements (here, the Master of Applied Computing at the University of Windsor). For each requirement it shows whether it appears met, may not be met, or was not found, with a confidence value and the page and sentence it used. The tool never admits or rejects. The reviewer decides.

**Scope.** Public criteria only. Internal criteria, such as adjusting grades for the applicant's home country or university, are not covered. This is a course prototype on invented applicants, not a system for real applications. Any university use would need a formal approval process.

**The checks are rule-based, not an LLM, and the confidence values are fixed, not measured. No accuracy or speed claim is made yet.**

## Layout

- `frontend/`: Next.js (App Router) and TypeScript. The review screen.
- `backend/`: Node, Express and TypeScript. The API: requirements, analyzer, sample applications and the decision log.

## Run

Two terminals. Node 22 or newer.

```
cd backend
npm install
npm run dev        # http://localhost:4000
```

```
cd frontend
npm install
npm run dev        # http://localhost:3000
```

The frontend reads the API address from `NEXT_PUBLIC_API_URL` (default `http://localhost:4000`, see `frontend/.env.example`). The backend allows the frontend origin set in `FRONTEND_ORIGIN` (default `http://localhost:3000`).

## API

| Method | Path | What it does |
|---|---|---|
| GET | `/api/health` | Health check |
| GET | `/api/samples` | The three invented applications |
| POST | `/api/analyze` | Body `{ pages: string[] }`. Returns the analysis. Nothing is stored |
| POST | `/api/upload-profile` | Multipart CSV or Excel profile. Returns converted pages for analysis. Nothing is stored |
| GET, POST | `/api/decision` | Reads or appends the reviewer's decision and Yes/No answers to `backend/data/decisions.json`. Never stores application text |

## Where things are

- `backend/src/lib/requirements.ts`: the requirements from the program's public page. The number of reference letters (two) is a demo setting. Confirm exact figures with Graduate Studies.
- `backend/src/lib/analyzer.ts`: the rule-based analyzer. Replace `analyze()` with a model call later. The input (pages of text) and output stay the same.
- `backend/src/data/samples.ts`: Student 1 (strong), Student 2 (borderline), Student 3 (incomplete), all invented.
- `frontend/app/page.tsx`: the screen.

## Limits

The extractor reads simple patterns such as "Cumulative average: 82%" and "Overall band score 7.0", so real documents with other wording will be missed. To try your own text, choose "Paste an application", which is analyzed in memory only. Use your own applications or ones you have permission to use.
