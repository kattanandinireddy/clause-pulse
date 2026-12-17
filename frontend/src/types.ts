export type JobStatus = "queued" | "extracting" | "analyzing" | "completed" | "failed";

export type RiskLevel = "High" | "Medium" | "Low";

export type ClauseCategory = "Deadline" | "Penalty / SLA" | "Payment Terms" | "Eligibility";

export interface JobSummary {
  job_id: string;
  filename: string;
  status: JobStatus;
  page_count: number;
  created_at: string;
}

export interface Clause {
  id: number;
  category: ClauseCategory;
  risk_level: RiskLevel;
  page_number: number;
  snippet: string;
}

export interface JobDetail extends JobSummary {
  clauses: Clause[];
  grouped_by_category: Record<string, Clause[]>;
  risk_summary: Record<RiskLevel, number>;
}

export interface Citation {
  page_number: number;
  excerpt: string;
  score: number;
}

export interface AskResponse {
  job_id: string;
  question: string;
  answer: string;
  citations: Citation[];
}
