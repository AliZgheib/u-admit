# Programs and their published requirements

The graduate programs of the School of Computer Science at the University of Windsor: each admission requirement as the university publishes it, where it is published, and the setting on the **Programs** page that checks it. When no setting can express a requirement, the table says so and what the reviewer does instead.

**The reference is the current Graduate Calendar, Spring 2027 (W6).** It is the newest source and has every program in one file (team decision, 13 Dec 2026, on Winter 2027; moved to Spring 2027 on 20 Dec 2026, see [Calendar editions](#calendar-editions)). Where the calendar states a rule, the calendar wins. Where it is silent, the rule comes from the source the calendar points to (the Senate's English policy) or from the program's own Graduate Studies page and the admission page for all graduate programs.

The settings are kept in code with their sources, in [uwindsor-programs.ts](../backend/src/config/uwindsor-programs.ts) (MAC is `MAC` there, like the other programs; Faculty of Science programs are in [uwindsor-science.ts](../backend/src/config/uwindsor-science.ts)). Each program also carries its sources ([uwindsor-sources.ts](../backend/src/config/uwindsor-sources.ts)): every check on the results has a **Source** line that opens the page and shows the words it quotes, and the program page lists them. Every quote was checked word for word against its page. The tests in [cs-programs.test.ts](../backend/src/rules/cs-programs.test.ts) show they give the expected results. To put them on the site, run `npm run programs:apply` in `backend` (see [Programs from code](../README.md#programs-from-code) in the README): it shows the changes first, then saves them the way the Programs page does.

- [Sources](#sources)
- [Summary](#summary)
- [Master of Applied Computing (MAC)](#master-of-applied-computing-mac)
- [Master of Science in Computer Science (MSc)](#master-of-science-in-computer-science-msc)
- [PhD in Computer Science](#phd-in-computer-science)
- [What changed when the calendar became the reference](#what-changed-when-the-calendar-became-the-reference)
- [TOEFL's new score scale](#toefls-new-score-scale)
- [How averages are computed](#how-averages-are-computed)
- [What the settings cannot express](#what-the-settings-cannot-express)
- [Calendar editions](#calendar-editions)

## Sources

All read 13 Dec 2026 (W1 to W3 also on 12 Dec; W6 again on 20 Dec, in its Spring 2027 edition). No web page shows a "last updated" date. W1 and W2 are also the sources of the SRS.

| Code | Source | Used for |
|---|---|---|
| W6 | [Graduate Calendar, Spring 2027](https://www.uwindsor.ca/secretariat/sites/uwindsor.ca.secretariat/files/graduate_calendar_spring_2027.pdf): Computer Science, pp. 257 to 263; PhD rules, p. 11; documents, p. 26. The [calendars page](https://www.uwindsor.ca/secretariat/282/undergraduate-and-graduate-calendars) links the current edition and the earlier ones | **The reference** |
| W1 | [Graduate Studies: Applied Computing (MAC)](https://www.uwindsor.ca/graduate-studies/305/applied-computing) | MAC rules the calendar does not state |
| W2 | [Graduate Studies: admission requirements, all graduate programs](https://www.uwindsor.ca/graduate-studies/346/admission-requirements) | Test age, exemptions, references, PhD average |
| W3 | [Future Students: Master of Applied Computing](https://www.future.uwindsor.ca/program/master-of-applied-computing/) | MAC's Duolingo minimum |
| W4 | [Graduate Studies: Computer Science, MSc](https://www.uwindsor.ca/graduate-studies/494/computer-science) | MSc documents and English |
| W5 | [Graduate Studies: Computer Science, PhD](https://www.uwindsor.ca/graduate-studies/769/computer-science-phd-program) | PhD documents and English |
| S1 | [Senate, 9 Oct 2026](https://www.uwindsor.ca/secretariat/sites/uwindsor.ca.secretariat/files/s261009p_-_combined_oct_9_2026_senate_package.pdf), item 5.2.1: English policy, TOEFL revisions | Why the calendar says TOEFL 4.5 |
| S2 | [Academic Policy Committee, 17 Sep 2026](https://www.uwindsor.ca/secretariat/sites/uwindsor.ca.secretariat/files/apc260917a_september_17_2026_combined_apc_package_0.pdf), item 5.4: English policy, exemptions | The graduate exemption still uses W2's country list |
| E1 | [ETS: TOEFL iBT score scale update](https://toeflaccess.ets.org/help/en/articles/11758616-toefl-ibt-score-scale-update-what-you-need-to-know) and [score comparison](https://www.ets.org/toefl/institutions/ibt/score-scale-update.html) | The 1 to 6 scale and its 0 to 120 comparison |

S1 and S2 are meeting packages with items for approval. The Winter 2027 calendar already showed TOEFL 4.5, as S1 proposed, and Spring 2027 keeps it.

## Summary

In the tables, **Set?** is Yes when a setting checks the requirement as published, Partly when it checks it with a limit, and No when no setting can express it.

| Program | Requirements | Yes | Partly | No |
|---|---|---|---|---|
| MAC | 17 | 12 | 3 | 2 |
| MSc | 15 | 11 | 1 | 3 |
| PhD | 17 | 10 | 2 | 5 |
| **All** | **49** | **33** | **6** | **10** |

Of the 10 that cannot be set:

- 3 are judgements the tool leaves to the reviewer on purpose (the supervisor named in the MSc and PhD research statements, the PhD applicant's research ability);
- 1 is a rare route the reviewer checks (MAC: UWindsor's one-year program for graduates of other fields);
- 2 are a Duolingo minimum that no source publishes for the MSc and PhD;
- 4 need a new setting: a maximum statement length (MAC, MSc, PhD) and a thesis title and abstract document (PhD).

The MSc AI stream needs no program of its own: students apply to it internally after they accept an MSc offer (W4). The MAC AI specialization has no admission page of its own.

## Master of Applied Computing (MAC)

Program name on the site: "Master of Applied Computing (MAC)".

| Requirement as published | Source | Setting and value | Set? |
|---|---|---|---|
| "a 4-year bachelor degree in Computer Science or related discipline" | W6 | Minimum degree length 4; accepted fields: computer science, software engineering, computer engineering, information technology, information systems, data science, mathematics (the list is ours: W6 says "related discipline") | Yes |
| "a minimum major average of 70%" | W6 | Minimum average 70%; minimum GPA 3.0 (not published). The tool uses the average the transcript states, which may be the overall average, not the major average; when the transcript states none, it is [computed](#how-averages-are-computed) from all the course grades. No source lists MAC's core courses, so a major average cannot be computed | Partly |
| "or an average of 77% or better in the last 2 years of study" | W6 | Or, over the final years: 77%; final years counted: 2. [Computed](#how-averages-are-computed) from each course's year of study, unless staff type it in | Yes |
| A "statement of interest" | W6 | Statement of interest: required | Yes |
| The statement is "maximum 2 pages" and describes "a major technology project they have undertaken in the past 3 years" | W6 | None: no maximum length; the content is for the reviewer | No |
| A degree in another field qualifies after UWindsor's one-year "Bachelor of Computer Science for University Graduates program with a 70% average or better" | W6 | None: such a degree shows **Needs review** | No |
| IELTS 6.5, "no more than one band scores of 6.0, and no band score below 6.0" | W6 | IELTS: overall 6.5, each part 6, parts at the minimum 1 | Yes |
| "TOEFL of 4.5" (1 to 6 scale); for tests taken before 21 Jan 2026, "IBT-92 (a minimum of 23 in each band)" | W6, W1, E1 | TOEFL 1 to 6: overall 4.5. TOEFL 0 to 120: overall 92, each part 23 | Partly, see [TOEFL](#toefls-new-score-scale) |
| "5 or more grades below 70% in computer science courses" lowers the chances | W1, W3 | Main subject courses: a low grade is below 70%, at most 4 low grades, code prefixes CS, CSCI, CSIT, COMP, SENG, ECE (ours) | Yes |
| "2 or more backlogs in computer science core courses will not be admitted" | W1 | Most failed courses allowed: 1. Every main-subject course counts, since no source says which are core | Partly |
| "Minimum Pearson: 65" | W1 | Pearson: overall 65 | Yes |
| Duolingo "120 overall" | W3 | Duolingo: overall 120 | Yes |
| Scores "valid for 2 years", and "valid at the beginning of the term" | W2 | Results older than 24 months not accepted; still valid when the term starts | Yes |
| No test after a recent degree from Canada or a listed country | W2, S2 | Test exemption: W2's country lists, within 2 years | Yes |
| "Resume" | W1 | Resume: required | Yes |
| References from "two to three individuals, depending on your program" | W2 | Reference letters: required; minimum 2 (no MAC source gives a number) | Yes |
| "transcripts of all undergraduate and graduate work" | W6 | Transcript: required | Yes |

Also set: degree certificate required (the degree check reads it). Off: identity document (no source asks for one), **required subjects** (W6 only says applicants are "strongly encouraged to have a demonstrated background" in some areas), French tests.

## Master of Science in Computer Science (MSc)

Thesis-based. Program name on the site: "Master of Science in Computer Science (MSc)".

| Requirement as published | Source | Setting and value | Set? |
|---|---|---|---|
| "minimum 4-year BSc (Honours) degree Computer science or equivalent" | W6 | Minimum degree length 4; accepted fields: computer science. Another field shows Needs review, for the reviewer to judge "equivalent" | Yes |
| "an overall average of at least 70% or equivalent" | W6 | Minimum average 70%; minimum GPA 3.0 (not published, as for MAC) | Yes |
| Core courses: Design and Analysis of Algorithms, Operating Systems, Database Systems, Principles of Programming Languages, Discrete Mathematics. Applicants lacking one "may be admitted with course conditions" | W6 | Required subjects: those five, found by words in course titles; subjects that may be missing 0, so a missing one shows Needs review; minimum grade 50% (not published: a pass) | Yes |
| IELTS, as for MAC | W6 | As for MAC | Yes |
| "TOEFL of 4.5 or equivalent"; for tests before 21 Jan 2026, "IBT-92 (a minimum of 23 in each band)" | W6, W4, E1 | As for MAC | Partly |
| "Minimum Pearson: 65" | W4 | Pearson: overall 65 | Yes |
| Duolingo is accepted, with no minimum for this program | W2 | Duolingo off, so a Duolingo result shows Needs review | No |
| Test validity, as for MAC | W2 | As for MAC | Yes |
| Test exemption, as for MAC | W2, S2 | As for MAC | Yes |
| "MSc Study Plan/Research Statement Form" | W4 | Statement of interest: required | Yes |
| The statement is "500 words or less" | W4 | None: there is only a minimum length | No |
| The statement names "potential supervisor(s), and area(s) of research interest" | W4 | None: the reviewer reads it | No |
| "Resume or Curriculum Vitae." | W4 | Resume: required | Yes |
| "Two academic referee assessments." | W4 | Reference letters: required; minimum 2 | Yes |
| "transcripts of all undergraduate and graduate work" | W6 | Transcript: required. One transcript is read per application | Yes |

Also set: degree certificate required (the degree check reads it). Left off: main subject courses (low grades and backlogs are MAC rules), the final-years route, French tests, identity document. Not a check on the applicant: the deadlines (W4: Fall April 15, Winter August 15, Summer December 15).

## PhD in Computer Science

Program name on the site: "PhD in Computer Science".

| Requirement as published | Source | Setting and value | Set? |
|---|---|---|---|
| "a master's degree" (Computer Science); the PhD rules allow "in exceptional cases, a four-year Bachelor's degree" | W6 | Minimum degree level: master's. A bachelor's shows Needs review. Minimum degree length 0 (a master's has no stated length) | Yes |
| "in computer science or a closely related field". Other disciplines "at the discretion of the Admissions Committee" | W6 | Accepted fields: computer science. Another field shows Needs review | Yes |
| "a minimum average of 77% (or equivalent)" | W6, W2 | Minimum average 77%; minimum GPA 3.3 (not published: W6 pairs 77% with B+). Only one transcript per application, so staff enter the master's average | Partly |
| "the ability to conduct independent research", for example a research-based thesis or project | W6 | None: the reviewer judges | No |
| "Title and abstract of your Computer Science Master's Research Thesis." | W5 | None: there is no document type for it | No |
| "PhD Research Statement Form" | W5 | Statement of interest: required | Yes |
| The statement is "500 words or less" | W5 | None: there is only a minimum length | No |
| The statement names "potential supervisor(s), and area(s) of research interest" | W5 | None: the reviewer reads it | No |
| "Resume or Curriculum Vitae which includes a list of publications, if any." | W5 | Resume: required | Yes |
| "Three academic referee assessments." | W5 | Reference letters: required; minimum 3 | Yes |
| IELTS, as for MAC | W6 | As for MAC | Yes |
| TOEFL, as for the MSc | W6, W5, E1 | As for MAC | Partly |
| "Minimum Pearson: 65" | W5 | Pearson: overall 65 | Yes |
| Duolingo accepted, no minimum | W2 | Off | No |
| Test validity, as for MAC | W2 | As for MAC | Yes |
| Test exemption, as for MAC | W2, S2 | As for MAC | Yes |
| "transcripts of all undergraduate and graduate work" | W6 | Transcript: required | Yes |

Also set: degree certificate required (the degree check reads it). Left off: main subject courses, required subjects, the final-years route, French tests, identity document.

## What changed when the calendar became the reference

| Program | Setting | Before (source) | Now (source) |
|---|---|---|---|
| MAC | Second average route | 77% over the last 3 years (W1, W3, SRS R2) | 77% over the last **2** years (W6) |
| MAC | Required subjects | 8 subjects, all values "default" (no source) | **None** (W6: "strongly encouraged" only) |
| All three | TOEFL | 92 overall, 23 in each part (W1, W4, W5) | **4.5 on the 1 to 6 scale** for tests from 21 Jan 2026 (W6, S1); 92 and 23 kept for older tests (E1) |
| PhD | Degree level | Any degree in the field | **A master's** (W6); a bachelor's shows Needs review |
| PhD | Average | 77% (W2) | 77% (W6 and W2) |

Unchanged, because the calendar does not state them: low grades and backlogs (MAC), Pearson, Duolingo, the resume, the number of letters, test validity and the exemption.

## TOEFL's new score scale

Since 21 January 2026, TOEFL iBT reports section and total scores from 1 to 6, in steps of 0.5 (E1). Until January 2028 the report also prints a comparable total on the old 0 to 120 scale (90 for a 4.5). An old total of 92 falls in the 4.5 band (86 and up), so the calendar's 4.5 and the old 92 are about the same bar. ETS advises keeping the old requirement for tests taken before the change, which stay valid for two years.

The tool has one test for each scale: **TOEFL iBT, 0 to 120** for tests taken before 21 Jan 2026 and **TOEFL iBT, 1 to 6** for tests from that date. A result whose date does not fit its scale is not compared, and the check says which one to use. The comparable 0 to 120 total on a 2026 report is not used.

The Senate's policy for all programs (S1) also asks for a writing score of 4.0. The settings apply one part minimum to all four parts, so that alone cannot be set: the reviewer checks the writing score.

## How averages are computed

SRS FR-04; agreed 14 Dec 2026, after Priyanka's test cases TC-11 and TC-12 asked for the method.

- **The overall average** the transcript states is used when it states one. Otherwise it is computed from the courses.
- **The average over the final years** staff type in is used when they type one. Otherwise it is computed from the courses whose year of study is among the program's final years (MAC: 2), counted back from the last year the transcript shows. It is computed only when every counted course has a year; the reader takes it from year or semester headings (semesters 1 and 2 are year 1).
- **Which courses count:** every graded attempt with a percentage, completed or failed. Withdrawn and in-progress courses have no grade; a course graded only by a letter or a GPA is left out, and the note says how many.
- **Retakes** count as the program's retake setting says (MAC: the latest attempt).
- **Weighting:** by credits when every counted course shows its credits, otherwise a plain mean; the note says which.
- **Rounding:** to one decimal place. The rounded value is the one compared, as the reviewer sees it.

The result says "(computed)" and its note gives the number of courses and the method, so the reviewer can check it against the transcript.

## What the settings cannot express

| Gap | Programs | What the reviewer does now | What would close it |
|---|---|---|---|
| A maximum statement length | MAC (2 pages), MSc and PhD (500 words) | Checks the length | A maximum length setting |
| A thesis title and abstract | PhD | Checks the uploaded files | A new document type |
| What the statement says (supervisor, technology project) | All | Reads it | Nothing: a judgement |
| Research ability | PhD | Judges it | Nothing: a judgement |
| UWindsor's one-year program for graduates of other fields | MAC | Checks the transcript | A rare route; not planned |
| A Duolingo minimum | MSc and PhD | Judges the result | A published minimum |
| TOEFL writing of at least 4.0 | All | Checks the writing score | A minimum for one part |
| Which degree the average comes from | PhD | Enters the master's average | More than one transcript per application |
| The major average | MAC | Uses the overall average, stated or computed | A published list of MAC's core courses |
| Which courses are "core" for backlogs | MAC | Confirms the failed courses listed | A published list of core courses |

## Faculty of Science programs and a calendar warning (16 Dec 2026)

Ten Faculty of Science programs were added from each program's Graduate Studies page and the admission page for all graduate programs (W2): Biological Sciences, Chemistry and Biochemistry, Physics, Mathematics and Statistics and Environmental Science, each as an MSc and a PhD. Their settings and sources are in [uwindsor-science.ts](../backend/src/config/uwindsor-science.ts). Earth Sciences is left out: its page says admission is suspended from Fall 2026.

- **The Graduate Calendar was not available on 16 Dec 2026.** Both `graduate_calendar_winter_2027_0.pdf` and `_1.pdf` returned "not found", so no value here was checked against it. The cause was a new edition: see [Calendar editions](#calendar-editions).
- **Values these pages do not state are assumptions:** the degree and its length, the GPA equivalent of each average, the reference-letter count where no page gives one (2 for a master's, 3 for a PhD), and the accepted degree fields. Confirm them with each department.
- **TOEFL iBT is 83 on these pages**, not the 92 the Computer Science programs use. No page gives a minimum for the 1 to 6 TOEFL scale or for Duolingo, so both are off.
- **Physics MSc:** the page asks for 75% "in the last 2 years of full-time study". The tool checks the transcript's overall average against 75%.
- **Demo data:** `npm run demo:seed -- --org <id> --write` adds made-up applications (created by "demo-seed"); `--clear --write` removes exactly those.

## Calendar editions

The university publishes a new Graduate Calendar each term. The [calendars page](https://www.uwindsor.ca/secretariat/282/undergraduate-and-graduate-calendars) links the current edition and lists the earlier ones under "Prior Graduate Calendars". When an edition is archived, its file can get a new address: Winter 2027 was `graduate_calendar_winter_2027_0.pdf` and became `graduate_calendar_winter_2027.pdf` when Spring 2027 came out (between 13 and 16 Dec 2026). The calendars page is therefore the stable place to find the calendar, and the edition and address the programs cite are kept in one place, `GRADUATE_CALENDAR` in [uwindsor-sources.ts](../backend/src/config/uwindsor-sources.ts).

| Edition | Address | Checked | Result |
|---|---|---|---|
| Winter 2027 | `graduate_calendar_winter_2027_0.pdf`, now `graduate_calendar_winter_2027.pdf` | 13 Dec 2026 | Every quote matched word for word; made the reference |
| Spring 2027 | `graduate_calendar_spring_2027.pdf` | 20 Dec 2026 | Same text as Winter 2027 on all 306 pages apart from the term name; all 13 calendar quotes on the same pages. Now the reference; no setting changed |

To move to a new edition: find each calendar quote in it, on its page, then change `GRADUATE_CALENDAR` and run `npm run programs:apply` (the dry run lists only the new labels and links).
