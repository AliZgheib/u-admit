import type { Source } from "./program-config.js";

// The University of Windsor pages behind the programs' settings, read 13 Dec 2026. Each check on the results
// links to its source, so anyone can open the rule it applies. docs/programs.md lists the same sources with codes.

// W6, the reference: the current Graduate Calendar, as the calendars page lists it. The PDF's address changes
// when a new edition comes out and the old one is archived (Winter 2027 lost its "_0" then), so the calendars
// page is the stable place to find it. Spring 2027 has the same text as Winter 2027 apart from the term name
// (compared 20 Dec 2026), and every quote below was found on the same page.
export const GRADUATE_CALENDAR = {
  index: "https://www.uwindsor.ca/secretariat/282/undergraduate-and-graduate-calendars",
  edition: "Spring 2027",
  url: "https://www.uwindsor.ca/secretariat/sites/uwindsor.ca.secretariat/files/graduate_calendar_spring_2027.pdf",
  verified: "2026-12-20",
};

// The PDF's page numbers match the printed ones, so #page opens the quoted page.
export const calendar = (page: number, quote: string): Source => ({
  label: `Graduate Calendar, ${GRADUATE_CALENDAR.edition}, p. ${page}`,
  url: `${GRADUATE_CALENDAR.url}#page=${page}`,
  quote,
});

const page = (label: string, url: string) => (quote: string | null = null): Source => ({ label, url, quote });

export const W1 = page("Graduate Studies: Applied Computing (MAC)", "https://www.uwindsor.ca/graduate-studies/305/applied-computing");
export const W2 = page("Graduate Studies: admission requirements", "https://www.uwindsor.ca/graduate-studies/346/admission-requirements");
export const W3 = page("Future Students: Master of Applied Computing", "https://www.future.uwindsor.ca/program/master-of-applied-computing/");
export const W4 = page("Graduate Studies: Computer Science (MSc)", "https://www.uwindsor.ca/graduate-studies/494/computer-science");
export const W5 = page("Graduate Studies: Computer Science (PhD)", "https://www.uwindsor.ca/graduate-studies/769/computer-science-phd-program");
export const E1 = page("ETS: TOEFL iBT score scale update", "https://toeflaccess.ets.org/help/en/articles/11758616-toefl-ibt-score-scale-update-what-you-need-to-know");

// W2's exemption from the English test: a degree "within the past two years" at a Canadian institution or in a
// country on its list (the Senate's 2026 revision still points to that list). Names as W2 writes them, plus common spellings.
export const GRADUATE_EXEMPTION: { countries: string[]; countriesIfTaughtInEnglish: string[]; withinYears: number } = {
  countries: [
    "Canada", "Anguilla", "Antigua & Barbuda", "Australia", "Bahamas", "Barbados", "Belize", "Bermuda",
    "Botswana", "British Virgin Islands", "Cayman Islands", "Dominica", "Fiji", "Gambia", "Ghana",
    "Gibraltar", "Grenada", "Guyana", "Ireland (Republic of)", "Ireland", "Jamaica", "Kenya", "Lesotho",
    "Liberia", "Malawi", "Namibia", "New Zealand", "Nigeria", "Papua New Guinea", "St. Kitt's & Nevis",
    "St. Lucia", "St. Vincent & the Grenadines", "Seychelles", "Sierra Leone", "Singapore",
    "Solomon Islands", "Swaziland", "Eswatini", "Tanzania", "Tonga", "Trinidad & Tobago", "Turks & Caicos",
    "Uganda", "United Kingdom", "UK", "U.S.A.", "United States", "United States of America", "Zambia",
    "Zimbabwe",
  ],
  countriesIfTaughtInEnglish: ["Cameroon", "Malta", "Mauritius", "South Africa", "Vanuatu"],
  withinYears: 2,
};

// W2's rules for every graduate program's English test.
export const TEST_AGE = W2("All test scores are valid for 2 years from the date the test was taken. Tests must be valid at the beginning of the term in which a student starts their program.");
export const EXEMPTION = W2("Within the past two years you have completed a university degree at a Canadian institution.");
export const TRANSCRIPTS = calendar(26, "transcripts of all undergraduate and graduate work");

// The name check is UAdmit's own, so it has no published source and nothing to quote; it says so instead.
export const NAME_CHECK: Source = {
  label: "UAdmit's own check, not a published requirement: one applicant cannot use another person's documents",
  url: null,
  quote: null,
};
