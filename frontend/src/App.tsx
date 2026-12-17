import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  MessageSquareText,
  Send,
  ShieldAlert,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { askDocument, fetchJobDetail, fetchJobs, uploadPdf } from "./api";
import type { AskResponse, JobDetail, JobStatus, JobSummary, RiskLevel } from "./types";

const PIPELINE_STEPS: { key: JobStatus; label: string }[] = [
  { key: "queued", label: "Queued" },
  { key: "extracting", label: "Extracting Pages" },
  { key: "analyzing", label: "Analyzing Clauses" },
  { key: "completed", label: "Ready" },
];

const STARTER_PROMPTS = [
  "What is the penalty for late delivery?",
  "What are the payment terms?",
  "When is the submission deadline?",
];

const RISK_FILTERS: ("All" | "High Risk" | "Medium Risk" | "Low Risk")[] = [
  "All",
  "High Risk",
  "Medium Risk",
  "Low Risk",
];

function getStepIndex(status: JobStatus): number {
  const idx = PIPELINE_STEPS.findIndex((s) => s.key === status);
  return idx === -1 ? 0 : idx;
}

function getRiskBadgeClasses(risk: RiskLevel): string {
  switch (risk) {
    case "High":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "Medium":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "Low":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
}

function getCategoryBadgeClasses(category: string): string {
  switch (category) {
    case "Deadline":
      return "bg-indigo-50 text-indigo-700 border-indigo-200";
    case "Penalty / SLA":
      return "bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200";
    case "Payment Terms":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "Eligibility":
      return "bg-slate-100 text-slate-700 border-slate-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export default function App() {
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [jobDetail, setJobDetail] = useState<JobDetail | null>(null);
  const [riskFilter, setRiskFilter] = useState<(typeof RISK_FILTERS)[number]>("All");

  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [question, setQuestion] = useState("");
  const [isAsking, setIsAsking] = useState(false);
  const [qaResult, setQaResult] = useState<AskResponse | null>(null);
  const [highlightedPage, setHighlightedPage] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Load previously uploaded jobs on mount
  useEffect(() => {
    fetchJobs()
      .then((list) => {
        setJobs(list);
        if (list.length > 0 && !selectedJobId) {
          setSelectedJobId(list[0].job_id);
        }
      })
      .catch(() => {
        // Backend might not be started yet; ignore silently until user interacts
      });
  }, []);

  // Poll job detail every 1 second while the selected job is still processing
  useEffect(() => {
    if (!selectedJobId) {
      setJobDetail(null);
      return;
    }

    let cancelled = false;
    let timer: number | undefined;

    const loadDetail = async () => {
      try {
        const detail = await fetchJobDetail(selectedJobId);
        if (cancelled) return;
        setJobDetail(detail);

        // Sync status into sidebar list
        setJobs((prev) =>
          prev.map((j) =>
            j.job_id === detail.job_id
              ? { ...j, status: detail.status, page_count: detail.page_count }
              : j
          )
        );

        if (detail.status !== "completed" && detail.status !== "failed") {
          timer = window.setTimeout(loadDetail, 1000);
        }
      } catch {
        // Stop polling on error
      }
    };

    loadDetail();

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [selectedJobId]);

  const handleFileUpload = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setUploadError("Please select a valid .pdf file.");
      return;
    }

    setUploadError(null);
    setIsUploading(true);
    setQaResult(null);
    setHighlightedPage(null);

    try {
      const created = await uploadPdf(file);
      const newJob: JobSummary = {
        job_id: created.job_id,
        filename: created.filename,
        status: "queued",
        page_count: 0,
        created_at: new Date().toISOString(),
      };
      setJobs((prev) => [newJob, ...prev]);
      setSelectedJobId(created.job_id);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileUpload(file);
  };

  const handleAsk = async (promptText?: string) => {
    const query = (promptText ?? question).trim();
    if (!query || !selectedJobId) return;

    if (promptText) setQuestion(promptText);
    setIsAsking(true);
    setHighlightedPage(null);

    try {
      const response = await askDocument(selectedJobId, query);
      setQaResult(response);
      if (response.citations.length > 0) {
        setHighlightedPage(response.citations[0].page_number);
      }
    } catch (err) {
      setQaResult({
        job_id: selectedJobId,
        question: query,
        answer: err instanceof Error ? err.message : "Unable to answer question.",
        citations: [],
      });
    } finally {
      setIsAsking(false);
    }
  };

  const filteredClauses = useMemo(() => {
    if (!jobDetail) return [];
    if (riskFilter === "All") return jobDetail.clauses;
    const targetRisk = riskFilter.replace(" Risk", "") as RiskLevel;
    return jobDetail.clauses.filter((c) => c.risk_level === targetRisk);
  }, [jobDetail, riskFilter]);

  const activeStepIdx = jobDetail ? getStepIndex(jobDetail.status) : 0;

  return (
    <div className="min-h-screen bg-[#F7F8FC] text-[#0B0D26]">
      {/* Top Header */}
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B0D26] text-white shadow-sm">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-[#0B0D26]">
                ClausePulse
              </h1>
              <p className="text-xs text-slate-500">
                Async Document &amp; Clause Intelligence Pipeline
              </p>
            </div>
          </div>

          <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 sm:inline-flex">
            100% Local • Zero Paid API Keys
          </span>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-6 py-8 lg:grid-cols-12">
        {/* Left Sidebar: Upload + Document History */}
        <aside className="space-y-6 lg:col-span-4">
          {/* Upload Card */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">
              Upload Contract or RFP
            </h2>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition ${
                isDragging
                  ? "border-indigo-500 bg-indigo-50/60"
                  : "border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                  e.target.value = "";
                }}
              />
              <UploadCloud className="mx-auto mb-2 h-8 w-8 text-indigo-600" />
              <p className="text-sm font-semibold text-[#0B0D26]">
                {isUploading ? "Uploading PDF..." : "Drop a PDF here or click to browse"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Supports contracts, tenders &amp; RFP documents (.pdf)
              </p>
            </div>

            {uploadError && (
              <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {uploadError}
              </p>
            )}
          </section>

          {/* Previously Uploaded PDFs */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                Uploaded Documents
              </h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                {jobs.length}
              </span>
            </div>

            {jobs.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No documents yet. Upload <code className="font-mono">sample_tender_rfp.pdf</code> to begin.
              </p>
            ) : (
              <div className="space-y-2">
                {jobs.map((job) => {
                  const isSelected = job.job_id === selectedJobId;
                  return (
                    <button
                      key={job.job_id}
                      onClick={() => {
                        setSelectedJobId(job.job_id);
                        setQaResult(null);
                        setHighlightedPage(null);
                      }}
                      className={`flex w-full items-start justify-between rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? "border-[#0B0D26] bg-[#0B0D26]/[0.03] shadow-2xs"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#0B0D26]">
                            {job.filename}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {job.page_count > 0 ? `${job.page_count} pages` : "Processing..."} •{" "}
                            <span className="capitalize">{job.status}</span>
                          </p>
                        </div>
                      </div>
                      {job.status === "completed" ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      ) : job.status === "failed" ? (
                        <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                      ) : (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-600" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </aside>

        {/* Right Main Content: Pipeline Tracker, Clauses Dashboard & Q&A */}
        <div className="space-y-6 lg:col-span-8">
          {!jobDetail ? (
            <div className="flex h-80 flex-col items-center justify-center rounded-2xl border border-slate-200/90 bg-white p-8 text-center shadow-xs">
              <Sparkles className="mb-3 h-9 w-9 text-indigo-600" />
              <h2 className="text-lg font-bold text-[#0B0D26]">
                Ready to Analyze Your First Document
              </h2>
              <p className="mt-1 max-w-md text-sm text-slate-500">
                Upload a PDF contract or tender on the left. ClausePulse will extract pages
                asynchronously, flag risky clauses, and answer questions with page citations.
              </p>
            </div>
          ) : (
            <>
              {/* Live Pipeline Progress Tracker */}
              <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#0B0D26]">
                      {jobDetail.filename}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Job ID: <span className="font-mono">{jobDetail.job_id}</span> •{" "}
                      {jobDetail.page_count} {jobDetail.page_count === 1 ? "page" : "pages"}
                    </p>
                  </div>

                  {jobDetail.status === "failed" ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Processing Failed
                    </span>
                  ) : jobDetail.status === "completed" ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Analysis Complete
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                      <Clock className="h-3.5 w-3.5 animate-pulse" />
                      Running Pipeline...
                    </span>
                  )}
                </div>

                {/* 4-Step Visual Progress Bar */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {PIPELINE_STEPS.map((step, index) => {
                    const isDone =
                      jobDetail.status === "completed" || index < activeStepIdx;
                    const isCurrent =
                      jobDetail.status !== "completed" &&
                      jobDetail.status !== "failed" &&
                      index === activeStepIdx;

                    return (
                      <div
                        key={step.key}
                        className={`rounded-xl border p-3 transition ${
                          isDone
                            ? "border-emerald-200 bg-emerald-50/70"
                            : isCurrent
                            ? "border-indigo-300 bg-indigo-50/80"
                            : "border-slate-200 bg-slate-50/60"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {isDone ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          ) : isCurrent ? (
                            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                          ) : (
                            <div className="h-4 w-4 rounded-full border-2 border-slate-300" />
                          )}
                          <span
                            className={`text-xs font-semibold ${
                              isDone
                                ? "text-emerald-800"
                                : isCurrent
                                ? "text-indigo-800"
                                : "text-slate-500"
                            }`}
                          >
                            {step.label}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Extracted Clauses & Risk Dashboard */}
              <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-bold text-[#0B0D26]">
                      Extracted Clauses &amp; Risk Dashboard
                    </h3>
                    <p className="text-xs text-slate-500">
                      {jobDetail.clauses.length} key clauses detected across{" "}
                      {jobDetail.page_count} pages
                    </p>
                  </div>

                  {/* Risk Filter Pills */}
                  <div className="flex flex-wrap gap-2">
                    {RISK_FILTERS.map((filter) => (
                      <button
                        key={filter}
                        onClick={() => setRiskFilter(filter)}
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                          riskFilter === filter
                            ? "bg-[#0B0D26] text-white"
                            : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {filter}
                      </button>
                    ))}
                  </div>
                </div>

                {jobDetail.status !== "completed" ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    Waiting for clause extraction to finish...
                  </div>
                ) : filteredClauses.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    No clauses match the selected filter.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredClauses.map((clause) => {
                      const isCited = highlightedPage === clause.page_number;
                      return (
                        <article
                          key={clause.id}
                          className={`rounded-xl border p-4 transition ${
                            isCited
                              ? "border-indigo-400 bg-indigo-50/40 ring-2 ring-indigo-200"
                              : "border-slate-200 bg-slate-50/40 hover:border-slate-300"
                          }`}
                        >
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getRiskBadgeClasses(
                                  clause.risk_level
                                )}`}
                              >
                                {clause.risk_level} Risk
                              </span>
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getCategoryBadgeClasses(
                                  clause.category
                                )}`}
                              >
                                {clause.category}
                              </span>
                            </div>

                            <span className="rounded-md bg-[#0B0D26] px-2.5 py-0.5 text-xs font-semibold text-white">
                              Page {clause.page_number}
                            </span>
                          </div>

                          <p className="text-sm leading-relaxed text-[#0B0D26]">
                            {clause.snippet}
                          </p>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Source-Cited Document Q&A Panel */}
              <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
                <div className="mb-4 flex items-center gap-2">
                  <MessageSquareText className="h-5 w-5 text-indigo-600" />
                  <div>
                    <h3 className="text-base font-bold text-[#0B0D26]">
                      Source-Cited Document Q&amp;A
                    </h3>
                    <p className="text-xs text-slate-500">
                      Ask a question and verify every answer against exact PDF page citations.
                    </p>
                  </div>
                </div>

                {/* 3 Clickable Starter Prompts */}
                <div className="mb-4 flex flex-wrap gap-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      disabled={jobDetail.status !== "completed" || isAsking}
                      onClick={() => handleAsk(prompt)}
                      className="rounded-full border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-medium text-indigo-800 transition hover:bg-indigo-100 disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>

                {/* Question Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAsk();
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    disabled={jobDetail.status !== "completed"}
                    placeholder={
                      jobDetail.status === "completed"
                        ? "Ask anything about deadlines, penalties, payment terms..."
                        : "Document is still processing..."
                    }
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-[#0B0D26] placeholder-slate-400 focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
                  />
                  <button
                    type="submit"
                    disabled={jobDetail.status !== "completed" || isAsking || !question.trim()}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#0B0D26] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#191d4a] disabled:opacity-50"
                  >
                    {isAsking ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Ask
                  </button>
                </form>

                {/* Grounded Answer & Citations */}
                {qaResult && (
                  <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Grounded Answer
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-[#0B0D26]">
                        {qaResult.answer}
                      </p>
                    </div>

                    {qaResult.citations.length > 0 && (
                      <div className="border-t border-slate-200 pt-3">
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Source Citations (Click to highlight clauses)
                        </p>
                        <div className="space-y-2">
                          {qaResult.citations.map((cite, idx) => (
                            <button
                              key={`${cite.page_number}-${idx}`}
                              onClick={() => setHighlightedPage(cite.page_number)}
                              className={`block w-full rounded-lg border p-3 text-left transition ${
                                highlightedPage === cite.page_number
                                  ? "border-indigo-400 bg-indigo-50"
                                  : "border-slate-200 bg-white hover:border-slate-300"
                              }`}
                            >
                              <div className="mb-1 flex items-center justify-between">
                                <span className="rounded bg-[#0B0D26] px-2 py-0.5 text-xs font-semibold text-white">
                                  Page {cite.page_number}
                                </span>
                                <span className="text-xs text-slate-500">
                                  Match score: {cite.score}
                                </span>
                              </div>
                              <p className="text-xs leading-relaxed text-slate-700">
                                &ldquo;{cite.excerpt}&rdquo;
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
