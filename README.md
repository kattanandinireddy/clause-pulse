# ClausePulse — Async Document & Clause Intelligence Pipeline

ClausePulse is a clean, beginner-friendly full-stack web app for uploading contracts, tenders, or RFPs (`.pdf`), tracking asynchronous background processing stages, inspecting extracted risk clauses with page citations, and asking source-cited questions — **100% locally with zero paid API keys required**.

## Project Structure

```text
clause-pulse/
├── backend/
│   ├── requirements.txt       # Python dependencies
│   ├── database.py            # SQLite schema & connection helpers (documents.db)
│   ├── processor.py           # PDF text extraction, clause risk rules & Q&A scoring
│   ├── create_sample_pdf.py   # Generates a 4-page sample_tender_rfp.pdf
│   └── main.py                # FastAPI server + BackgroundTasks + CORS
├── frontend/
│   ├── package.json
│   └── src/
│       ├── api.ts             # Typed fetch helpers
│       ├── types.ts           # TypeScript interfaces
│       └── App.tsx            # Upload, live pipeline tracker, risk dashboard & Q&A
└── README.md
```

## 1. Run the Backend (FastAPI + SQLite + Optional Redis)

1. Open a terminal in `backend/`:
   ```powershell
   cd backend
   ```
2. Create & activate a virtual environment (or use the pre-created `.venv`):
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```
3. *(Optional)* Generate the sample 4-page tender PDF:
   ```powershell
   python create_sample_pdf.py
   ```
   This creates `backend/sample_tender_rfp.pdf`.
4. Start the FastAPI server:
   ```powershell
   uvicorn main:app --reload --port 8000
   ```
   > **Note on Redis:** ClausePulse writes live job progress to Redis (`redis://localhost:6379`) when available and automatically falls back to SQLite + in-memory tracking if Redis is not running.

## 2. Run the Frontend (React + TypeScript + Vite + Tailwind CSS)

1. Open a second terminal in `frontend/`:
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
2. Open [http://localhost:5173](http://localhost:5173) in your browser and upload `backend/sample_tender_rfp.pdf`!

## API Endpoints

- `POST /api/upload` — Accepts a `.pdf`, creates a `queued` job, and starts background processing.
- `GET /api/jobs` — Lists all uploaded documents and their live status.
- `GET /api/jobs/{job_id}` — Returns job status, page count, and extracted clauses grouped by category/risk.
- `POST /api/jobs/{job_id}/ask` — Answers a natural-language question using keyword overlap scoring and returns exact `Page X` citations.
##screenshots
<img width="1896" height="838" alt="image" src="https://github.com/user-attachments/assets/f01accd6-aa3a-4994-8684-04df984c095f" />
<img width="1890" height="832" alt="image" src="https://github.com/user-attachments/assets/5c5a6afd-c454-4241-b6b0-62cd3413fd19" />
<img width="1890" height="831" alt="image" src="https://github.com/user-attachments/assets/42b394f6-c8e5-4dad-9e81-69a15d1bae1e" />

