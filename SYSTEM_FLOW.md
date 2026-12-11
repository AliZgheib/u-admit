# UAdmit System Flow

## Overview

UAdmit is a two-process prototype:

- **Frontend:** Next.js, React, and TypeScript on port `3000`
- **Backend:** Express and TypeScript on port `4000`

```mermaid
flowchart TD
    User[Reviewer] --> UI[Next.js Review Screen]

    subgraph Frontend["Frontend - localhost:3000"]
        UI --> State[React State]
        State --> APIClient[lib/api.ts HTTP Client]
        UI --> Layout[layout.tsx]
        UI --> Styles[globals.css]
        UI --> Types[Frontend Types]
    end

    APIClient -->|HTTP and JSON| Express

    subgraph Backend["Backend - localhost:4000"]
        Express[Express server.ts]
        Express --> CORS[CORS and JSON Middleware]
        CORS --> Health[GET /api/health]
        CORS --> Samples[GET /api/samples]
        CORS --> Analyze[POST /api/analyze]
        CORS --> Upload[POST /api/upload-profile]
        CORS --> Decision[GET or POST /api/decision]

        Samples --> SampleData[samples.ts]
        Analyze --> Analyzer[analyzer.ts]
        Upload --> SpreadsheetParser[CSV and Excel conversion]
        SpreadsheetParser --> Analyzer
        Analyzer --> Requirements[requirements.ts]
        Analyzer --> SharedTypes[types.ts]
        Decision --> Decisions[(backend/data/decisions.json)]
    end

    Analyzer -->|Analysis JSON| APIClient
    APIClient --> State
    State --> UI
```

## End-to-End Request Flows

### 1. Loading the Application

```mermaid
sequenceDiagram
    participant U as User
    participant P as page.tsx
    participant A as api.ts
    participant S as Express
    participant D as samples.ts
    participant R as analyzer.ts

    U->>P: Open application
    P->>A: getSamples()
    A->>S: GET /api/samples
    S->>D: Read demo applications
    D-->>S: Three Sample objects
    S-->>A: JSON samples
    A-->>P: Update samples state

    P->>A: Analyze all samples for overview
    A->>S: POST /api/analyze
    S->>R: analyze(pages)
    R-->>S: Summary and results
    S-->>A: Analysis JSON
    A-->>P: Store overview counts
```

When a user selects an applicant, [frontend/app/page.tsx](frontend/app/page.tsx) sends the selected page array to the backend and displays:

- Application page text
- Requirement findings
- Confidence rings
- Evidence passages
- Yes/No reviewer feedback

### 2. Pasted Application Flow

```mermaid
flowchart LR
    Text[Textarea Text] --> Split[Split on ---]
    Split --> Pages[Page String Array]
    Pages -->|POST /api/analyze| Express
    Express --> Analyzer
    Analyzer --> Results
    Results --> PageUI[Requirement Cards and Highlights]
```

The textarea text is divided into pages in [frontend/app/page.tsx](frontend/app/page.tsx). Pasted text is sent for analysis only and is not persisted.

### 3. Uploaded Student Profile Flow

```mermaid
sequenceDiagram
    participant U as User
    participant P as page.tsx
    participant A as api.ts
    participant S as Express
    participant X as XLSX Parser
    participant R as analyzer.ts

    U->>P: Select Upload student profile
    U->>P: Choose CSV or Excel file
    P->>A: uploadProfile(file)
    A->>S: POST multipart /api/upload-profile
    S->>S: Multer validates size and extension
    S->>X: Read workbook or CSV
    X-->>S: Sheets and rows
    S-->>A: fileName, sheetCount, pages
    A-->>P: Converted page array
    P->>A: analyzePages(pages)
    A->>S: POST /api/analyze
    S->>R: analyze(pages)
    R-->>S: Summary and requirement results
    S-->>A: Analysis JSON
    A-->>P: Render application and findings
```

The upload mode accepts `.csv`, `.xls`, and `.xlsx` files. Multer receives the file in memory, [backend/src/server.ts](backend/src/server.ts) reads it with the XLSX library, and every worksheet becomes one application page.

Each worksheet is converted from table rows into pipe-separated text lines:

```text
SheetName
column value | column value
column value | column value
```

The converted pages are then passed through the existing `POST /api/analyze` flow. The file buffer and converted text are not stored in the decision log or on disk.

### 4. Backend Analysis Flow

```mermaid
flowchart TD
    Input[String array of pages] --> Split[Split pages into sentences]
    Split --> Degree[Degree Check]
    Split --> Average[Average Check]
    Split --> Grades[CS Grade Check]
    Split --> English[English Test Check]
    Split --> Statement[Statement Check]
    Split --> References[Reference Letter Check]

    Requirements[requirements.ts] --> Results
    Degree --> Results
    Average --> Results
    Grades --> Results
    English --> Results
    Statement --> Results
    References --> Results

    Results[RequirementResult Array]
    Results --> Summary[Count met, concern, missing]
    Summary --> Analysis[Analysis JSON]
```

The admission rules are defined in [backend/src/lib/requirements.ts](backend/src/lib/requirements.ts). Execution occurs in [backend/src/lib/analyzer.ts](backend/src/lib/analyzer.ts).

| Requirement | Rule                                 | Extraction                                  |
| ----------- | ------------------------------------ | ------------------------------------------- |
| Degree      | Related bachelor's degree            | Searches degree types and related fields    |
| Average     | At least 70%                         | Supports percentages and 4.0-style averages |
| CS grades   | Fewer than five courses below 70%    | Parses `Course: grade%` sentences           |
| English     | IELTS 6.5, TOEFL 92, or Duolingo 120 | Searches test names and scores              |
| Statement   | Statement is present                 | Searches for statement of interest/purpose  |
| References  | Two letters in this demo             | Counts reference-letter passages            |

Each requirement result contains:

- `status`: `met`, `concern`, or `missing`
- `confidence`: fixed value from 0.05 to 0.95
- `value`: extracted value
- `passages`: page number and evidence sentence

### 5. Reviewer Decision Flow

```mermaid
flowchart LR
    Reviewer[Reviewer] --> Verdicts[Yes or No per requirement]
    Reviewer --> Outcome[Admission Outcome]
    Reviewer --> Note[Optional note]

    Verdicts --> DecisionPayload
    Outcome --> DecisionPayload
    Note --> DecisionPayload

    DecisionPayload[POST decision payload] -->|No application text| Server
    Server --> JSON[(decisions.json)]
    JSON --> Counter[Return saved count]
```

The backend stores only:

- Timestamp
- Application source ID, `pasted`, or `uploaded: <file name>`
- Reviewer decision
- Optional note
- Yes/No verdicts

It does not store uploaded file contents, pasted application text, or sample page contents.

## Frontend Layers

- [frontend/app/layout.tsx](frontend/app/layout.tsx): root HTML structure and application metadata
- [frontend/app/page.tsx](frontend/app/page.tsx): main screen, React state, sample/paste/upload selection, evidence rendering, and reviewer controls
- [frontend/lib/api.ts](frontend/lib/api.ts): HTTP wrapper for backend endpoints, including multipart profile upload
- [frontend/lib/types.ts](frontend/lib/types.ts): frontend mirrors of backend response models
- [frontend/app/globals.css](frontend/app/globals.css): visual layout and status colors
- [frontend/next.config.ts](frontend/next.config.ts): Next.js configuration

The frontend reads `NEXT_PUBLIC_API_URL`, defaulting to `http://localhost:4000`.

## Backend Layers

- [backend/src/server.ts](backend/src/server.ts): Express startup, middleware, routes, and decision-file logging
- [backend/src/types.ts](backend/src/types.ts): domain and API TypeScript types
- [backend/src/lib/requirements.ts](backend/src/lib/requirements.ts): public admission requirements
- [backend/src/lib/analyzer.ts](backend/src/lib/analyzer.ts): rule-based application evaluation
- [backend/src/data/samples.ts](backend/src/data/samples.ts): three invented applicant packages

The backend upload layer uses:

- `multer`: multipart form parsing and in-memory file storage
- `xlsx`: CSV and Excel workbook parsing
- A 5 MB upload limit
- Allowed extensions: `.csv`, `.xls`, and `.xlsx`

The backend reads `FRONTEND_ORIGIN`, defaulting to `http://localhost:3000`, and uses it for CORS.

## API Contracts

| Request              | Backend behavior                                  | Response           |
| -------------------- | ------------------------------------------------- | ------------------ |
| `GET /api/health`    | Confirms server availability                      | `{ ok, name }`     |
| `GET /api/samples`   | Returns the three demo applications               | `Sample[]`         |
| `POST /api/analyze`  | Validates `pages: string[]` and runs the analyzer | `Analysis`         |
| `POST /api/upload-profile` | Uploads one CSV or Excel profile in memory | `{ fileName, sheetCount, pages }` |
| `GET /api/decision`  | Reads saved reviewer decisions                    | `unknown[]`        |
| `POST /api/decision` | Appends reviewer decision metadata                | `{ saved, total }` |

## Component Connections

```text
Next.js page
    |
    +--> page.tsx state
    |       |
    |       +--> sample selection
    |       +--> pasted text
    |       +--> uploaded CSV or Excel profile
    |       +--> analysis results
    |       +--> reviewer verdicts and decision
    |
    +--> lib/api.ts
            |
            +--> GET /api/samples
            +--> POST /api/analyze
            +--> POST /api/upload-profile
            +--> GET /api/decision
            +--> POST /api/decision
                    |
                    v
                Express server
                    |
                    +--> rule-based analyzer
                    +--> multer and XLSX file conversion
                    +--> requirement definitions
                    +--> sample data
                    +--> decisions.json
```

## Data Models

The frontend and backend use matching TypeScript structures for:

- `Status`: `met`, `concern`, or `missing`
- `Passage`: page number and sentence
- `Finding`: status, confidence, extracted value, and passages
- `Requirement`: ID, label, and rule text
- `RequirementResult`: requirement fields plus finding fields
- `Analysis`: page count, summary counts, and result array
- `Sample`: sample ID, title, and page array

## Boundaries and Limitations

- Confidence values are fixed demo values, not measured model accuracy.
- The analyzer uses regular expressions and simple sentence patterns.
- It does not cover internal university criteria.
- The tool pre-screens applications but does not accept or reject anyone.
- Human reviewers make the final decision.
- The prototype uses no database; decisions are written to a local JSON file.
