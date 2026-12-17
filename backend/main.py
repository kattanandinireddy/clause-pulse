import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import BackgroundTasks, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from database import get_connection, init_db
from processor import answer_question, get_live_status, process_pdf

UPLOAD_DIR = Path(__file__).resolve().parent / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)

app = FastAPI(title="ClausePulse API", version="1.0.0")

# Allow local Vite frontend to call this API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    init_db()


class AskRequest(BaseModel):
    question: str


@app.post("/api/upload")
async def upload_pdf(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Please upload a valid .pdf file.")

    job_id = str(uuid.uuid4())[:8]
    safe_name = Path(file.filename).name
    saved_path = UPLOAD_DIR / f"{job_id}_{safe_name}"

    contents = await file.read()
    saved_path.write_bytes(contents)

    created_at = datetime.now(timezone.utc).isoformat()
    conn = get_connection()
    try:
        conn.execute(
            """
            INSERT INTO jobs (id, filename, status, page_count, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (job_id, safe_name, "queued", 0, created_at),
        )
        conn.commit()
    finally:
        conn.close()

    # Kick off async background processing without blocking the HTTP response
    background_tasks.add_task(process_pdf, job_id, str(saved_path))

    return {"job_id": job_id, "filename": safe_name, "status": "queued"}


@app.get("/api/jobs")
def list_jobs():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT id, filename, status, page_count, created_at FROM jobs ORDER BY created_at DESC"
        ).fetchall()
    finally:
        conn.close()

    jobs = []
    for row in rows:
        jobs.append(
            {
                "job_id": row["id"],
                "filename": row["filename"],
                "status": get_live_status(row["id"], row["status"]),
                "page_count": row["page_count"],
                "created_at": row["created_at"],
            }
        )
    return {"jobs": jobs}


@app.get("/api/jobs/{job_id}")
def get_job_detail(job_id: str):
    conn = get_connection()
    try:
        job = conn.execute(
            "SELECT id, filename, status, page_count, created_at FROM jobs WHERE id = ?",
            (job_id,),
        ).fetchone()

        if job is None:
            raise HTTPException(status_code=404, detail="Job not found.")

        clause_rows = conn.execute(
            """
            SELECT id, category, risk_level, page_number, snippet
            FROM clauses
            WHERE job_id = ?
            ORDER BY
                CASE risk_level WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END,
                page_number ASC
            """,
            (job_id,),
        ).fetchall()
    finally:
        conn.close()

    clauses = [
        {
            "id": row["id"],
            "category": row["category"],
            "risk_level": row["risk_level"],
            "page_number": row["page_number"],
            "snippet": row["snippet"],
        }
        for row in clause_rows
    ]

    # Group counts for quick dashboard summaries
    by_category: dict[str, list[dict]] = {}
    by_risk: dict[str, int] = {"High": 0, "Medium": 0, "Low": 0}
    for clause in clauses:
        by_category.setdefault(clause["category"], []).append(clause)
        by_risk[clause["risk_level"]] = by_risk.get(clause["risk_level"], 0) + 1

    return {
        "job_id": job["id"],
        "filename": job["filename"],
        "status": get_live_status(job["id"], job["status"]),
        "page_count": job["page_count"],
        "created_at": job["created_at"],
        "clauses": clauses,
        "grouped_by_category": by_category,
        "risk_summary": by_risk,
    }


@app.post("/api/jobs/{job_id}/ask")
def ask_document(job_id: str, payload: AskRequest):
    conn = get_connection()
    try:
        job = conn.execute("SELECT id, status FROM jobs WHERE id = ?", (job_id,)).fetchone()
    finally:
        conn.close()

    if job is None:
        raise HTTPException(status_code=404, detail="Job not found.")

    if not payload.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    result = answer_question(job_id, payload.question)
    return {
        "job_id": job_id,
        "question": payload.question,
        "answer": result["answer"],
        "citations": result["citations"],
    }
