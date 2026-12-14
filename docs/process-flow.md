# Process flow

How an application moves through UAdmit, from setting up a university to recording a decision. For how the system carries out each step, read [system-flow.md](system-flow.md).

- [Who takes part](#who-takes-part)
- [Setting up a university](#setting-up-a-university)
- [Reviewing an application](#reviewing-an-application)
- [Application status](#application-status)
- [Reading a result](#reading-a-result)
- [Changing what a program asks for](#changing-what-a-program-asks-for)
- [What the Overview shows](#what-the-overview-shows)

## Who takes part

| Who | How they get in | What they do |
|---|---|---|
| Admin | organization admin in Clerk | everything a member does, and: add, edit and delete programs; invite staff and change roles on the **Team** page; delete applications |
| Member | any other role in the organization | create applications, upload documents, check the facts, evaluate, answer Yes or No, record decisions, view program settings |
| Applicant | no account | sends documents to the university. Staff upload them |
| The tool | none | reads three kinds of document, runs the checks and shows what it found. It never decides |

## Setting up a university

```mermaid
flowchart TD
  org["Create an organization in Clerk<br/>for the university, with its first admin"]
  invite["An admin invites staff by email<br/>on the Team page"]
  join["Staff sign up through the<br/>invitation and sign in"]
  role{"Role in the<br/>organization?"}
  admin["Admin"]
  member["Member"]
  program["The admin adds a program on the Programs page,<br/>checks the settings and saves"]
  ready(["Staff create applications"])

  org --> invite --> join --> role
  role -->|"org:admin"| admin
  role -->|"any other role"| member
  admin --> program --> ready
  member -->|"once a program exists"| ready
```

1. In the Clerk dashboard, create an organization for the university and add its first admin.
2. Admins invite staff by email from the **Team** page. Staff sign up through the invitation.
3. An admin adds a program on the **Programs** page, checks its settings and saves. The first program starts from the Master of Applied Computing defaults. A later one starts as a copy of the first program's settings.
4. Staff can now create applications for that program.

A user with no active university sees "Choose a university from the menu at the top first." and cannot use the app until they belong to one.

## Reviewing an application

```mermaid
flowchart TD
  create(["Staff create the application:<br/>program, applicant name, intake"])

  subgraph s1 ["Step 1: Documents"]
    upload["Upload a file and choose its type"]
    readable{"Transcript, English test<br/>or degree certificate?"}
    read["The tool reads it and puts<br/>the values into the form"]
    stored["Stored and counted, not read"]
    more{"More documents?"}
    upload --> readable
    readable -->|yes| read
    readable -->|no| stored
    read --> more
    stored --> more
    more -->|yes| upload
  end

  subgraph s2 ["Step 2: Applicant facts"]
    check["Check each value against the document,<br/>correct it, add what is missing"]
    evaluate["Save and evaluate"]
    check --> evaluate
  end

  subgraph s3 ["Step 3: Results"]
    rules["The rules engine compares the facts<br/>with the program settings"]
    show["Each check: Appears met,<br/>Needs review or Not found"]
    answer["The reviewer answers Is this right?<br/>Yes or No on each check"]
    rules --> show --> answer
  end

  subgraph s4 ["Step 4: Decision"]
    decide["The reviewer chooses the outcome<br/>and adds a reason"]
    recorded["Decision recorded"]
    decide --> recorded
  end

  create --> upload
  more -->|no| check
  evaluate --> rules
  answer --> gap{"Anything missing<br/>or wrong?"}
  gap -->|"a document is missing"| upload
  gap -->|"a value is wrong"| check
  gap -->|no| decide
  recorded --> waiting{"Requested more<br/>documents?"}
  waiting -->|"yes, when they arrive"| upload
  waiting -->|no| finish(["Done"])
```

Create the application on the **Applications** page: the program, the applicant's full name and the intake (the current term or one of the next eight). Choose the intake now. It cannot be changed later, and the English check needs it when the program requires the result to be valid at the start of the term.

The application opens on four steps. Staff can move between them at any time. An application that has been evaluated opens on **Results**.

### Step 1: Documents

- Choose the document type and the file (PDF, PNG, JPEG or WEBP, up to 4 MB), then choose **Upload**.
- A transcript, English test report or degree certificate is read right after upload, and the values go into the form. If the form already has transcript or degree values that did not come from this file, the tool asks before replacing them.
- On each file, **View reading** shows what was read and the name on the document. **Read again** reads it once more. **Add to the form** adds a reading that was not added. **Remove** deletes the file and the values taken from it.
- Statements, reference letters, resumes, identity documents and recognition letters are stored and counted, not read.

### Step 2: Applicant facts

Check every value against the documents, correct it, and fill in what the documents do not state.

- **Degree**: degree, field, program length (only when you can confirm it), level, country of the institution, date awarded.
- **Transcript**: the overall average as stated (a percentage, or a GPA out of 4.0), the average over the final years, and the courses. The final-years average is shown only for a program that accepts that route, and is only needed when the overall average is below the minimum. Either average can be left empty: UAdmit then computes it from the course grades, and the final years from each course's year of study. Courses, with their year of study and credits, can be edited, added, or pasted as `code, title, grade` lines, with `W` for withdrawn. A pasted grade below 60 is marked failed, so check the status against the transcript.
- **English test results**: test, overall score, the four parts, test date. Leave the parts empty for a test that does not report them. For TOEFL, pick the scale the report uses: 0 to 120 for tests taken before 21 Jan 2026, 1 to 6 from that date.
- **Statement word count**: shown only when the program sets a minimum.

Choose **Save facts** to keep working, or **Save and evaluate** to run the checks.

### Step 3: Results

- A bar and a line sum up the required checks: met, need review, not found.
- **Documents** shows each document type: green when received, grey when not.
- **Checks** shows, for each requirement, the status, what was found, the rule that was applied ("Asked: ...") and notes, such as the courses below the threshold.
- Answer **Is this right?** with Yes or No on each check. The answers measure how far the tool can be trusted. They do not change the result.
- Earlier evaluations are listed with their date, settings version and summary.

If a document is missing or a value is wrong, go back, fix it and evaluate again. Every evaluation is kept.

### Step 4: Decision

- Choose **Admit**, **Admit with conditions**, **Request more documents** or **Do not admit**. Add a reason if you like (up to 2,000 characters), then choose **Record decision**.
- The decision is linked to the latest evaluation. All decisions on the application appear as a timeline, newest first. The Overview counts the latest one.
- After **Request more documents**, upload the new documents when they arrive, evaluate again and record a new decision.

## Application status

```mermaid
stateDiagram-v2
  state "Draft" as draft
  state "In review" as in_review
  state "Decided" as decided

  [*] --> draft: application created
  draft --> in_review: first evaluation
  draft --> decided: decision recorded
  in_review --> in_review: evaluated again
  in_review --> decided: decision recorded
  decided --> decided: evaluated again, or a new decision
  draft --> [*]: deleted by an admin
  in_review --> [*]: deleted by an admin
  decided --> [*]: deleted by an admin
```

| Status | Meaning |
|---|---|
| Draft | created, not evaluated yet |
| In review | evaluated at least once, no decision yet |
| Decided | at least one decision recorded. It stays decided when the application is evaluated or decided again |

Only an admin can delete an application, whatever its status. Deleting a decided application erases its decision too. The audit log keeps who deleted it.

## Reading a result

| On screen | Meaning | What to do |
|---|---|---|
| Appears met | the facts meet the setting | check the value against the document, then answer Yes or No |
| Needs review | the facts may not meet the setting, or a person has to supply or confirm something: a degree length or level, the intake, the average over the final years, a statement word count, a degree's award date, or whether a degree was taught in English | read the notes, fix the facts if needed, then decide |
| Not found | nothing to check, such as no transcript or no English result | upload the document or enter the facts |

## Changing what a program asks for

```mermaid
flowchart LR
  edit["An admin changes the settings<br/>and chooses Save settings"] --> valid{"Settings valid?"}
  valid -->|no| err["Error shown,<br/>nothing saved"]
  valid -->|yes| saved["Saved as a new version"]
  saved --> newer["New evaluations<br/>use the new settings"]
  saved --> older["Earlier evaluations keep<br/>the settings they used"]
```

Only an admin can change settings. Members see the same page read-only.

1. Open **Programs**, choose the program, change the settings and choose **Save settings**.
2. The settings are saved as a new version. New evaluations use it. Earlier evaluations keep the settings they used, and the Results step shows each one's version.
3. A program that has applications cannot be deleted.

## What the Overview shows

- How many applications are in draft, in review and decided. The in-review count links to that list.
- The latest decision of each application, by outcome.
- Reviewer agreement: the share of Yes answers. A small number of answers does not support a general claim.
- The requirements flagged most often in each application's latest evaluation.
