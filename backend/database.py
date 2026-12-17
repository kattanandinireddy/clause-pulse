import sqlite3
from pathlib import Path

# Store the SQLite database file right inside the backend/ folder
DB_PATH = Path(__file__).resolve().parent / "documents.db"


def get_connection() -> sqlite3.Connection:
    """Open a SQLite connection with dict-like row access."""
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Create the jobs, chunks, and clauses tables if they do not exist yet."""
    conn = get_connection()
    try:
        cursor = conn.cursor()

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                status TEXT NOT NULL,
                page_count INTEGER DEFAULT 0,
                created_at TEXT NOT NULL
            )
            """
        )

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS chunks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                job_id TEXT NOT NULL,
                page_number INTEGER NOT NULL,
                text TEXT NOT NULL,
                FOREIGN KEY (job_id) REFERENCES jobs (id)
            )
            """
        )

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS clauses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                job_id TEXT NOT NULL,
                category TEXT NOT NULL,
                risk_level TEXT NOT NULL,
                page_number INTEGER NOT NULL,
                snippet TEXT NOT NULL,
                FOREIGN KEY (job_id) REFERENCES jobs (id)
            )
            """
        )

        conn.commit()
    finally:
        conn.close()
