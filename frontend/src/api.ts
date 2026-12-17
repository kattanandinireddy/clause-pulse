import type { AskResponse, JobDetail, JobSummary } from "./types";

const API_BASE = "http://localhost:8000";

export async function uploadPdf(file: File): Promise<{ job_id: string; filename: string; status: string }> {
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch(`${API_BASE}/api/upload`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to upload PDF.");
  }
  return res.json();
}

export async function fetchJobs(): Promise<JobSummary[]> {
  const res = await fetch(`${API_BASE}/api/jobs`);
  if (!res.ok) {
    throw new Error("Failed to load uploaded documents.");
  }
  const data = await res.json();
  return data.jobs;
}

export async function fetchJobDetail(jobId: string): Promise<JobDetail> {
  const res = await fetch(`${API_BASE}/api/jobs/${jobId}`);
  if (!res.ok) {
    throw new Error("Failed to load job details.");
  }
  return res.json();
}

export async function askDocument(jobId: string, question: string): Promise<AskResponse> {
  const res = await fetch(`${API_BASE}/api/jobs/${jobId}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to get an answer.");
  }
  return res.json();
}
