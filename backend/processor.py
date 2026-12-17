import re
import time
from collections import Counter
from pathlib import Path

from pypdf import PdfReader

from database import get_connection

# Optional Redis client for fast live status tracking.
# If Redis is not running locally, we fall back cleanly to an in-memory dict + SQLite.
try:
    import redis

    redis_client = redis.Redis(host="localhost", port=6379, db=0, decode_responses=True)
except Exception:
    redis_client = None

# In-memory fallback status store when Redis is unavailable
memory_status_store: dict[str, str] = {}

# Common English words to ignore when scoring Q&A keyword overlap
STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from",
    "has", "have", "he", "in", "is", "it", "its", "of", "on", "or",
    "that", "the", "this", "to", "was", "were", "will", "with", "what",
    "when", "where", "which", "who", "whom", "whose", "why", "how",
    "can", "could", "should", "would", "do", "does", "did", "any",
    "all", "must", "shall", "may", "per", "than", "then", "there",
}

# Keyword rules for categorizing extracted sentences into clause types
CATEGORY_KEYWORDS = {
    "Deadline": [
        "deadline", "due date", "submit", "submission", "no later than",
        "within", "calendar days", "business days", "closing date", "timeline",
        "effective date", "expiry", "valid until", "before",
    ],
    "Penalty / SLA": [
        "liquidated damages", "penalty", "penalties", "forfeit", "terminate",
        "termination", "breach", "default", "sla", "service level", "uptime",
        "delay", "late delivery", "deduction", "indemnify", "liability",
    ],
    "Payment Terms": [
        "payment", "invoice", "milestone", "net 30", "net 45", "net 60",
        "fee", "fees", "retainer", "advance", "installment", "reimburse",
        "billing", "currency", "usd", "inr", "bank transfer",
    ],
    "Eligibility": [
        "eligibility", "eligible", "turnover", "iso", "certified", "certification",
        "experience", "minimum", "qualification", "registered", "license",
        "bidder", "vendor must", "annual revenue", "track record",
    ],
}

# Risk keywords checked in priority order (High -> Medium -> Low)
HIGH_RISK_KEYWORDS = [
    "liquidated damages", "forfeit", "penalty", "penalties",
    "terminate", "termination", "breach", "indemnify", "blacklisted",
]
MEDIUM_RISK_KEYWORDS = [
    "deadline", "due date", "late", "delay", "sla", "uptime",
    "deduction", "minimum", "iso", "turnover", "net 45", "net 60",
]


def set_job_status(job_id: str, status: str, page_count: int | None = None) -> None:
    """Update job status in Redis (with safe fallback) and SQLite."""
    memory_status_store[job_id] = status

    if redis_client is not None:
        try:
            redis_client.set(f"clausepulse:job:{job_id}:status", status, ex=3600)
        except Exception:
            pass

    conn = get_connection()
    try:
        if page_count is not None:
            conn.execute(
                "UPDATE jobs SET status = ?, page_count = ? WHERE id = ?",
                (status, page_count, job_id),
            )
        else:
            conn.execute(
                "UPDATE jobs SET status = ? WHERE id = ?",
                (status, job_id),
            )
        conn.commit()
    finally:
        conn.close()


def get_live_status(job_id: str, db_status: str) -> str:
    """Read the latest status from Redis if available, else memory/SQLite."""
    if redis_client is not None:
        try:
            cached = redis_client.get(f"clausepulse:job:{job_id}:status")
            if cached:
                return cached
        except Exception:
            pass
    return memory_status_store.get(job_id, db_status)


def split_into_sentences(text: str) -> list[str]:
    """Split raw page text into clean, readable sentences."""
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return []
    raw_sentences = re.split(r"(?<=[.!?])\s+", cleaned)
    return [s.strip() for s in raw_sentences if len(s.strip()) >= 25]


def classify_clause(sentence: str) -> tuple[str, str] | None:
    """Return (category, risk_level) if the sentence matches a clause rule."""
    lower = sentence.lower()

    matched_category = None
    for category, keywords in CATEGORY_KEYWORDS.items():
        if any(kw in lower for kw in keywords):
            matched_category = category
            break

    if matched_category is None:
        return None

    if any(kw in lower for kw in HIGH_RISK_KEYWORDS):
        risk_level = "High"
    elif any(kw in lower for kw in MEDIUM_RISK_KEYWORDS):
        risk_level = "Medium"
    else:
        risk_level = "Low"

    return matched_category, risk_level


def process_pdf(job_id: str, pdf_path: str) -> None:
    """
    Background worker that extracts PDF pages, updates pipeline stages,
    saves page chunks, and extracts categorized risk clauses.
    """
    try:
        # Stage 1: Extracting pages
        set_job_status(job_id, "extracting")
        time.sleep(1.0)  # Realistic stage delay so the UI progress bar is visible

        reader = PdfReader(str(Path(pdf_path)))
        page_count = len(reader.pages)

        conn = get_connection()
        try:
            for page_idx, page in enumerate(reader.pages, start=1):
                page_text = page.extract_text() or ""
                conn.execute(
                    "INSERT INTO chunks (job_id, page_number, text) VALUES (?, ?, ?)",
                    (job_id, page_idx, page_text.strip()),
                )
            conn.commit()
        finally:
            conn.close()

        set_job_status(job_id, "extracting", page_count=page_count)

        # Stage 2: Analyzing clauses
        set_job_status(job_id, "analyzing")
        time.sleep(1.2)

        conn = get_connection()
        try:
            rows = conn.execute(
                "SELECT page_number, text FROM chunks WHERE job_id = ? ORDER BY page_number",
                (job_id,),
            ).fetchall()

            seen_snippets: set[str] = set()
            for row in rows:
                page_num = row["page_number"]
                sentences = split_into_sentences(row["text"])
                for sentence in sentences:
                    result = classify_clause(sentence)
                    if result is None:
                        continue
                    category, risk_level = result
                    snippet = sentence[:360] + ("..." if len(sentence) > 360 else "")
                    if snippet in seen_snippets:
                        continue
                    seen_snippets.add(snippet)
                    conn.execute(
                        """
                        INSERT INTO clauses (job_id, category, risk_level, page_number, snippet)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                        (job_id, category, risk_level, page_num, snippet),
                    )
            conn.commit()
        finally:
            conn.close()

        # Stage 3: Completed
        set_job_status(job_id, "completed", page_count=page_count)

    except Exception as exc:
        print(f"[ClausePulse] Failed processing job {job_id}: {exc}")
        set_job_status(job_id, "failed")


def tokenize(text: str) -> list[str]:
    """Lowercase alphanumeric tokens excluding stopwords."""
    words = re.findall(r"[a-z0-9]+", text.lower())
    return [w for w in words if w not in STOPWORDS and len(w) > 1]


def answer_question(job_id: str, question: str) -> dict:
    """
    Score stored page chunks by keyword overlap against the question and
    return a grounded answer with exact Page X citations.
    """
    query_tokens = tokenize(question)
    if not query_tokens:
        return {
            "answer": "Please enter a more specific question about the document.",
            "citations": [],
        }

    conn = get_connection()
    try:
        chunks = conn.execute(
            "SELECT page_number, text FROM chunks WHERE job_id = ? ORDER BY page_number",
            (job_id,),
        ).fetchall()
    finally:
        conn.close()

    if not chunks:
        return {
            "answer": "No extracted text was found for this document yet.",
            "citations": [],
        }

    # Score each sentence across all pages so we can cite the exact sentence and page
    scored_matches = []
    query_counts = Counter(query_tokens)

    for chunk in chunks:
        page_num = chunk["page_number"]
        sentences = split_into_sentences(chunk["text"])
        for sentence in sentences:
            sent_tokens = tokenize(sentence)
            if not sent_tokens:
                continue
            sent_counts = Counter(sent_tokens)
            # Overlap score: sum of matched term frequencies + bonus for unique term coverage
            unique_overlap = sum(1 for tok in query_counts if tok in sent_counts)
            if unique_overlap == 0:
                continue
            total_hits = sum(min(query_counts[tok], sent_counts[tok]) for tok in query_counts)
            score = (unique_overlap * 2.0) + total_hits
            scored_matches.append(
                {
                    "page_number": page_num,
                    "excerpt": sentence,
                    "score": score,
                }
            )

    if not scored_matches:
        return {
            "answer": (
                "I couldn't find an exact match for that question in the uploaded PDF. "
                "Try asking about deadlines, penalties, payment terms, or eligibility."
            ),
            "citations": [],
        }

    scored_matches.sort(key=lambda item: item["score"], reverse=True)
    top_matches = scored_matches[:3]

    # Build a clear, grounded summary from the top 1-2 matching sentences
    best = top_matches[0]
    if len(top_matches) > 1 and top_matches[1]["page_number"] != best["page_number"]:
        answer_text = (
            f"Based on Page {best['page_number']}: {best['excerpt']} "
            f"(Also noted on Page {top_matches[1]['page_number']}: {top_matches[1]['excerpt']})"
        )
    else:
        answer_text = f"Based on Page {best['page_number']}: {best['excerpt']}"

    citations = [
        {
            "page_number": m["page_number"],
            "excerpt": m["excerpt"],
            "score": round(m["score"], 2),
        }
        for m in top_matches
    ]

    return {
        "answer": answer_text,
        "citations": citations,
    }
