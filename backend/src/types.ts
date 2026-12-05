export type Status = "met" | "concern" | "missing";

export interface Passage {
  page: number;
  sentence: string;
}

export interface Requirement {
  id: string;
  label: string;
  rule: string;
}

export interface Finding {
  status: Status;
  confidence: number;
  value: string;
  passages: Passage[];
}

export interface RequirementResult extends Finding, Requirement {}

export interface Analysis {
  pageCount: number;
  summary: Record<Status, number>;
  results: RequirementResult[];
}

export interface Sample {
  id: string;
  title: string;
  pages: string[];
}
