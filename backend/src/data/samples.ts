// Three demo applications to the Master of Applied Computing (MAC), University of Windsor.
// Applicants and documents are invented. Each is a list of pages, like a scanned package.
import type { Sample } from "../types.js";

let seed = 11;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)];
const num = (lo: number, hi: number): number => Math.round(lo + rnd() * (hi - lo));

function filler(label: string): string {
  return `${label}. ${pick([
    "Document received and scanned.",
    "Seal and signature verified by the issuing office.",
    "Copy certified as a true copy of the original.",
  ])} Reference number ${num(100000, 999999)}.`;
}

// a transcript page: each course is its own sentence, "Course: 78%."
type Course = [string, number];

function transcript(year: string, courses: Course[]): string {
  return `Official transcript, ${year}. ${courses.map(([c, g]) => `${c}: ${g}%.`).join(" ")}`;
}

function statementOfInterest(words: number, name: string, field: string): string {
  const parts = [
    `My name is ${name} and I am applying to the Master of Applied Computing at the University of Windsor.`,
    `During my undergraduate studies in ${field} I built a course scheduling tool for my department, and I learned how much planning and testing matters.`,
    "I have worked as a junior developer, maintaining a payment service and helping reduce failed transactions.",
    "I am interested in applied computing because it connects technical work with the real needs of users and organizations.",
    "I chose this program for its focus on applied projects and want to learn how teams deliver reliable software.",
    "After graduating, I plan to work as a software engineer in Ontario and contribute to tools that help small organizations.",
  ];
  let out = "Statement of interest. ";
  let i = 0;
  while (out.split(/\s+/).length < words) out += parts[i++ % parts.length] + " ";
  return out.trim();
}

const letter = (role: string): string =>
  `${role} writes: I have known the applicant for over a year and recommend them without reservation. They are reliable, curious and communicate clearly.`;

interface MakeArgs {
  name: string; field: string; degreeLine: string; average: string; english: string;
  years: Course[][]; letters: string[]; sopWords: number;
}

function make({ name, field, degreeLine, average, english, years, letters, sopWords }: MakeArgs): string[] {
  const pages: string[] = [];
  pages.push(`Application form. Applicant: ${name}. Program: Master of Applied Computing (MAC), University of Windsor. Intake: Fall 2027.`);
  years.forEach((c, i) => pages.push(transcript(`Year ${i + 1}`, c)));
  pages.push(`Transcript summary. ${average} ${filler("Registrar summary")}`);
  pages.push(`Degree certificate. ${degreeLine} ${filler("Certificate")}`);
  pages.push(english);
  pages.push(`Curriculum vitae. ${name}. ${pick(["Junior developer", "Teaching assistant", "Intern"])} for ${num(1, 3)} years. Skills: JavaScript, Python, SQL, Git. ${filler("CV page")}`);
  if (sopWords) pages.push(statementOfInterest(sopWords, name, field));
  letters.forEach((l, i) => pages.push(`Reference letter ${i + 1}. ${l} ${filler("Letter")}`));
  while (pages.length < 14) pages.push(`${filler("Supporting document")} Course outline attached for ${pick(["Operating Systems", "Computer Networks", "Statistics", "Technical Writing"])}.`);
  return pages;
}

export const SAMPLES: Sample[] = [
  {
    id: "A",
    title: "Student 1 (strong)",
    pages: make({
      name: "Student 1",
      field: "computer science",
      degreeLine: "Bachelor of Science in Computer Science, awarded June 2026.",
      average: "Cumulative average: 82%.",
      english: "IELTS Academic test report. Overall band score 7.0. Listening 7.5, Reading 7.0, Writing 6.5, Speaking 7.0. Test date 2026-03-14.",
      years: [
        [["Programming Fundamentals", 84], ["Calculus I", 79], ["Discrete Mathematics", 81], ["Technical Writing", 88]],
        [["Data Structures", 86], ["Algorithms", 78], ["Object-Oriented Programming", 85], ["Linear Algebra", 80]],
        [["Database Systems", 88], ["Operating Systems", 76], ["Computer Networks", 74], ["Statistics", 82]],
        [["Software Engineering", 87], ["Web Development", 90], ["Computer Architecture", 72], ["Numerical Methods", 79]],
      ],
      letters: [letter("A professor in the Department of Computer Science"), letter("An engineering manager")],
      sopWords: 190,
    }),
  },
  {
    id: "B",
    title: "Student 2 (borderline)",
    pages: make({
      name: "Student 2",
      field: "electrical engineering",
      degreeLine: "Bachelor of Engineering in Electrical Engineering, awarded May 2025.",
      average: "Final average: 68%.",
      english: "IELTS Academic test report. Overall band score 6.0. Listening 6.0, Reading 6.5, Writing 5.5, Speaking 6.0. Test date 2026-01-20.",
      years: [
        [["Introduction to Programming", 66], ["Calculus I", 71], ["Circuits I", 69], ["Physics", 72]],
        [["Data Structures", 62], ["Algorithms", 68], ["Digital Logic", 70], ["Linear Algebra", 67]],
        [["Database Systems", 64], ["Operating Systems", 69], ["Signals and Systems", 66], ["Statistics", 71]],
        [["Computer Networks", 65], ["Software Engineering", 73], ["Control Systems", 68], ["Technical Writing", 75]],
      ],
      letters: [letter("A professor in the Department of Electrical Engineering"), letter("A lab supervisor")],
      sopWords: 170,
    }),
  },
  {
    id: "C",
    title: "Student 3 (incomplete)",
    pages: make({
      name: "Student 3",
      field: "information technology",
      degreeLine: "Bachelor of Science in Information Technology, awarded June 2026.",
      average: "Overall GPA: 3.4/4.0.",
      english: "Supporting document. Language test result not attached.",
      years: [
        [["Programming Fundamentals", 78], ["Calculus I", 74], ["Discrete Mathematics", 72], ["Technical Writing", 85]],
        [["Data Structures", 77], ["Algorithms", 73], ["Object-Oriented Programming", 80], ["Statistics", 76]],
        [["Database Systems", 82], ["Operating Systems", 71], ["Computer Networks", 75], ["Web Development", 84]],
        [["Software Engineering", 79], ["Computer Architecture", 70], ["Project Management", 81], ["Linear Algebra", 72]],
      ],
      letters: [letter("A professor in the School of Computing")],
      sopWords: 0,
    }),
  },
];
