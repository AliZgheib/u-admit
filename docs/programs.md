# Programs and their published requirements

The graduate programs of the School of Computer Science at the University of Windsor: each admission requirement as the university publishes it, where it is published, and the setting on the **Programs** page that checks it. When no setting can express a requirement, the table says so and what the reviewer does instead.

The settings themselves are kept in code with their sources: the Master of Applied Computing in `DEFAULT_CONFIG` ([program-config.ts](../backend/src/config/program-config.ts)), the MSc and the PhD in [cs-programs.test.ts](../backend/src/rules/cs-programs.test.ts), whose tests show the settings give the expected results. To add one of these programs on the site, enter the values from this page.

- [Sources](#sources)
- [Summary](#summary)
- [Master of Science in Computer Science (MSc)](#master-of-science-in-computer-science-msc)
- [PhD in Computer Science](#phd-in-computer-science)
- [Master of Applied Computing (MAC)](#master-of-applied-computing-mac)
- [TOEFL's new score scale](#toefls-new-score-scale)
- [What the settings cannot express](#what-the-settings-cannot-express)

## Sources

No page shows a "last updated" date. W1 and W2 are also the sources of the SRS.

| Code | Page | Read |
|---|---|---|
| W1 | [Graduate Studies: Applied Computing (MAC)](https://www.uwindsor.ca/graduate-studies/305/applied-computing) | 12 Dec 2026 |
| W2 | [Graduate Studies: admission requirements, all graduate programs](https://www.uwindsor.ca/graduate-studies/346/admission-requirements) | 12 and 13 Dec 2026 |
| W3 | [Future Students: Master of Applied Computing](https://www.future.uwindsor.ca/program/master-of-applied-computing/) | 12 Dec 2026 |
| W4 | [Graduate Studies: Computer Science, MSc](https://www.uwindsor.ca/graduate-studies/494/computer-science) | 13 Dec 2026 |
| W5 | [Graduate Studies: Computer Science, PhD](https://www.uwindsor.ca/graduate-studies/769/computer-science-phd-program) | 13 Dec 2026 |
| W6 | [Graduate Calendar, Winter 2027](https://www.uwindsor.ca/secretariat/sites/uwindsor.ca.secretariat/files/graduate_calendar_winter_2027_0.pdf), Computer Science section (pp. 257 to 263) and the PhD regulations (p. 10). W4 and W5 point to it for admission eligibility | 13 Dec 2026 |
| E1 | [ETS: TOEFL iBT score scale update](https://toeflaccess.ets.org/help/en/articles/11758616-toefl-ibt-score-scale-update-what-you-need-to-know) | 13 Dec 2026 |

## Summary

The MSc and the PhD together publish 32 requirements. **20 are checked by settings alone, 3 partly, and 9 cannot be set.** Of the 9:

- 3 are judgements the tool leaves to the reviewer on purpose (the supervisor named in each research statement, the PhD applicant's research ability);
- 2 are a Duolingo minimum that no page publishes;
- 4 need a new setting: the degree level (a master's for the PhD), a thesis title and abstract document, and a maximum statement length (MSc and PhD).

The MSc AI stream needs no program of its own: students apply to it internally after they accept an MSc offer (W4). The MAC AI specialization has no admission page of its own.

In the tables, **Set?** is Yes when the setting checks the requirement as published, Partly when it checks it with a limit, and No when no setting can express it.

## Master of Science in Computer Science (MSc)

Thesis-based. Program name on the site: "Master of Science in Computer Science (MSc)".

| Requirement as published | Source | Setting and value | Set? |
|---|---|---|---|
| "minimum 4-year BSc (Honours) degree Computer science or equivalent" | W6 | Minimum degree length 4; accepted fields: computer science. Another field shows **Needs review**, for the reviewer to judge "equivalent" | Yes |
| "an overall average of at least 70% or equivalent" | W6 | Minimum average 70%; minimum GPA 3.0 (not published, as for MAC) | Yes |
| Core courses: Design and Analysis of Algorithms, Operating Systems, Database Systems, Principles of Programming Languages, Discrete Mathematics. Applicants lacking one "may be admitted with course conditions" | W6 | Required subjects: those five, found by words in course titles; subjects that may be missing 0, so a missing one shows Needs review; minimum grade 50% (not published: a pass) | Yes |
| IELTS 6.5, "no individual band score below 6.0 and no more than one band score of 6.0" | W4 | IELTS: overall 6.5, each part 6, parts at the minimum 1 | Yes |
| TOEFL "IBT-92 (a minimum of 23 in each band)" | W4 | TOEFL: overall 92, each part 23 | Partly, see [TOEFL](#toefls-new-score-scale) |
| "Minimum Pearson: 65" | W4 | Pearson: overall 65 | Yes |
| Duolingo is an accepted test, with no minimum for this program | W2 | Duolingo off, so a Duolingo result shows Needs review | No |
| Scores "valid for 2 years", and "valid at the beginning of the term" | W2 | Results older than 24 months not accepted; still valid when the term starts | Yes |
| No test after a recent degree from Canada or a listed country | W2 | Test exemption: the same country lists as MAC, within 2 years | Yes |
| "MSc Study Plan/Research Statement Form" | W4 | Statement of interest: required | Yes |
| The statement is "500 words or less" | W4 | None: there is only a minimum length | No |
| The statement names "potential supervisor(s), and area(s) of research interest" | W4 | None: the reviewer reads it | No |
| "Resume or Curriculum Vitae." | W4 | Resume: required | Yes |
| "Two academic referee assessments." | W4 | Reference letters: required; minimum 2 | Yes |
| Unofficial transcripts "of all postsecondary schools attended" | W2 | Transcript: required. One transcript is read per application | Yes |

Also set: degree certificate required (no page lists it; the degree check reads it, as for MAC). Left off: main subject courses (low grades and backlogs are MAC rules), the last-three-years route, French tests, identity document. Not a check on the applicant: the deadlines (Fall: April 15, Winter: August 15, Summer: December 15).

## PhD in Computer Science

Program name on the site: "PhD in Computer Science".

| Requirement as published | Source | Setting and value | Set? |
|---|---|---|---|
| "a master's degree" (W6, Computer Science). The general PhD rule: "a Master's degree or, in exceptional cases, a four-year Bachelor's degree" | W6 | None: no setting for the degree level, so a bachelor's passes. Minimum degree length 0, since a master's has no stated length | No |
| "in computer science or a closely related field". Other disciplines "may be considered ... at the discretion of the Admissions Committee" | W6 | Accepted fields: computer science. Another field shows Needs review | Yes |
| "Ph.D. programs: minimum 77%" | W2, W6 | Minimum average 77%; minimum GPA 3.3 (not published: W6 pairs 77% with B+). Only one transcript per application, so staff enter the master's average | Partly |
| "the ability to conduct independent research", for example a research-based thesis or project | W6 | None: the reviewer judges | No |
| "Title and abstract of your Computer Science Master's Research Thesis." | W5 | None: there is no document type for it | No |
| "PhD Research Statement Form" | W5 | Statement of interest: required | Yes |
| The statement is "500 words or less" | W5 | None: there is only a minimum length | No |
| The statement names "potential supervisor(s), and area(s) of research interest" | W5 | None: the reviewer reads it | No |
| "Resume or Curriculum Vitae which includes a list of publications, if any." | W5 | Resume: required | Yes |
| "Three academic referee assessments." | W5 | Reference letters: required; minimum 3 | Yes |
| IELTS, as for the MSc | W5 | As for the MSc | Yes |
| TOEFL, as for the MSc | W5 | As for the MSc | Partly |
| Pearson 65 | W5 | As for the MSc | Yes |
| Duolingo accepted, no minimum | W2 | Off | No |
| Test validity, as for the MSc | W2 | As for the MSc | Yes |
| Test exemption, as for the MSc | W2 | As for the MSc | Yes |
| Unofficial transcripts | W2 | Transcript: required | Yes |

Also set: degree certificate required (not listed; the degree check reads it). Left off: main subject courses, required subjects, the last-three-years route, French tests, identity document.

## Master of Applied Computing (MAC)

The MAC values and the quote behind each are in `DEFAULT_CONFIG`. This section lists only where the sources disagree with it or with each other. The calendar (W6) is the official source, as W3 itself says ("your source for official information").

| Point | W1 and W3 (and SRS R2) | W6, the calendar | The tool today |
|---|---|---|---|
| Second route for the average | 77% over the last **3** years | 77% "in the last **2** years of study" | 3 years. To decide with the team, then the SRS |
| Statement of interest | Required | "maximum 2 pages", with "a description of a major technology project they have undertaken in the past 3 years" | Required. Length and content not checked |
| Degree outside computer science | Not mentioned | Eligible after UWindsor's one-year "Bachelor of Computer Science for University Graduates program with a 70% average or better" | Not checked: such a degree shows Needs review |
| TOEFL | IBT-92, 23 in each band | "TOEFL of 4.5" | 92 and 23. See below |
| Required subjects | Not mentioned | Applicants "are strongly encouraged to have a demonstrated background" in some areas; nothing is required | Eight subjects checked (Discrete Structures to Software Engineering), all values marked "default" in the code. No page requires them |

The average is also compared as the transcript states it. W1 asks for the **major** average, which a transcript may not state.

## TOEFL's new score scale

Since 21 January 2026, TOEFL iBT reports section and total scores from 1 to 6, in steps of 0.5 (E1). Until January 2028 the score report also gives an estimate of the total on the old 0 to 120 scale. The calendar (W6) already uses the new scale ("TOEFL of 4.5"). W1, W3, W4 and W5 still use the old one, and so does the tool (92 overall, 23 in each part).

So for a TOEFL taken in 2026, staff can check the comparable total against 92, but the section scores, now 1 to 6, cannot be compared with 23. The parts check flags them. Accepting the new scale needs a change to the test settings. To decide with the team.

## What the settings cannot express

| Gap | Programs | What the reviewer does now | What would close it |
|---|---|---|---|
| The degree level (bachelor's or master's) | PhD | Checks the degree title | A degree level setting, and the level as a fact read from the certificate |
| A thesis title and abstract | PhD | Checks the uploaded files | A new document type |
| A maximum statement length | MSc and PhD (500 words), MAC (2 pages, W6) | Checks the length | A maximum words setting |
| What the statement says (supervisor, technology project) | All | Reads it | Nothing: a judgement |
| Which degree the average comes from | PhD | Enters the master's average | More than one transcript per application |
| Research ability | PhD | Judges it | Nothing: a judgement |
| A Duolingo minimum | MSc and PhD | Judges the result | A published minimum |
| TOEFL on the 1 to 6 scale | All | Uses the comparable total | A scale for each test |
| The major average, and the last two or three years | MAC | Types the averages in | Computing them from the courses (FR-04 in the SRS) |

The first three change the program settings, so the team agrees them first.
