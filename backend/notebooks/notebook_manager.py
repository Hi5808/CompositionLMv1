"""
Notebook Manager module using SQLite.
Handles CRUD operations for notebooks, documents, and chat history.
"""

import json
import logging
import sqlite3
import uuid
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

from backend.config import settings

logger = logging.getLogger(__name__)


class NotebookManager:
    """SQLite-based notebook and data management."""

    def __init__(self, db_path: Path = None):
        self.db_path = db_path or settings.DATA_DIR / "notebooks.db"
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _get_connection(self) -> sqlite3.Connection:
        """Get a database connection with row factory."""
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA foreign_keys=ON")
        return conn

    def _init_db(self):
        """Initialize the database schema."""
        conn = self._get_connection()
        cursor = conn.cursor()

        # Notebooks table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS notebooks (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)

        # Documents table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
                notebook_id TEXT NOT NULL,
                name TEXT NOT NULL,
                doc_type TEXT NOT NULL,
                file_path TEXT,
                url TEXT,
                transcript TEXT,
                chunk_count INTEGER DEFAULT 0,
                status TEXT DEFAULT 'processing',
                created_at TEXT NOT NULL,
                FOREIGN KEY (notebook_id) REFERENCES notebooks(id) ON DELETE CASCADE
            )
        """)

        # Chat messages table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                notebook_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                sources TEXT DEFAULT '[]',
                created_at TEXT NOT NULL,
                FOREIGN KEY (notebook_id) REFERENCES notebooks(id) ON DELETE CASCADE
            )
        """)

        # Create indexes
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_documents_notebook 
            ON documents(notebook_id)
        """)
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_messages_notebook 
            ON messages(notebook_id)
        """)

        conn.commit()
        conn.close()
        logger.info(f"Database initialized: {self.db_path}")

    # === Notebook Operations ===

    def create_notebook(self, name: str, description: str = "") -> Dict:
        """Create a new notebook."""
        notebook_id = str(uuid.uuid4())[:8]
        now = datetime.utcnow().isoformat()

        conn = self._get_connection()
        cursor = conn.cursor()
        cursor.execute(
            "INSERT INTO notebooks (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            (notebook_id, name, description, now, now),
        )
        conn.commit()
        conn.close()

        logger.info(f"Created notebook: {notebook_id} - {name}")
        return {"id": notebook_id, "name": name, "description": description, "created_at": now}

    def list_notebooks(self) -> List[Dict]:
        """List all notebooks."""
        conn = self._get_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM notebooks ORDER BY updated_at DESC")
        notebooks = [dict(row) for row in cursor.fetchall()]
        conn.close()
        return notebooks

    def get_notebook(self, notebook_id: str) -> Optional[Dict]:
        """Get a single notebook by ID."""
        conn = self._get_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM notebooks WHERE id = ?", (notebook_id,))
        row = cursor.fetchone()
        conn.close()
        return dict(row) if row else None

    def delete_notebook(self, notebook_id: str) -> bool:
        """Delete a notebook and all its data."""
        conn = self._get_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM notebooks WHERE id = ?", (notebook_id,))
        conn.commit()
        conn.close()
        logger.info(f"Deleted notebook: {notebook_id}")
        return cursor.rowcount > 0

    def update_notebook(self, notebook_id: str, name: str = None, description: str = None) -> Optional[Dict]:
        """Update a notebook's name or description."""
        conn = self._get_connection()
        cursor = conn.cursor()

        updates = []
        params = []
        if name:
            updates.append("name = ?")
            params.append(name)
        if description is not None:
            updates.append("description = ?")
            params.append(description)

        if updates:
            updates.append("updated_at = ?")
            params.append(datetime.utcnow().isoformat())
            params.append(notebook_id)
            cursor.execute(
                f"UPDATE notebooks SET {', '.join(updates)} WHERE id = ?",
                params,
            )
            conn.commit()

        conn.close()
        return self.get_notebook(notebook_id)

    # === Document Operations ===

    def add_document(
        self,
        notebook_id: str,
        name: str,
        doc_type: str,
        file_path: str = None,
        url: str = None,
    ) -> Dict:
        """Add a document to a notebook."""
        doc_id = str(uuid.uuid4())[:8]
        now = datetime.utcnow().isoformat()

        conn = self._get_connection()
        cursor = conn.cursor()
        cursor.execute(
            """INSERT INTO documents 
               (id, notebook_id, name, doc_type, file_path, url, status, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (doc_id, notebook_id, name, doc_type, file_path, url, "processing", now),
        )
        conn.commit()
        conn.close()

        logger.info(f"Added document {doc_id} to notebook {notebook_id}")
        return {
            "id": doc_id,
            "notebook_id": notebook_id,
            "name": name,
            "doc_type": doc_type,
            "status": "processing",
            "created_at": now,
        }

    def list_documents(self, notebook_id: str) -> List[Dict]:
        """List all documents in a notebook."""
        conn = self._get_connection()
        cursor = conn.cursor()
        cursor.execute(
            "SELECT * FROM documents WHERE notebook_id = ? ORDER BY created_at DESC",
            (notebook_id,),
        )
        docs = [dict(row) for row in cursor.fetchall()]
        conn.close()
        return docs

    def get_document(self, doc_id: str) -> Optional[Dict]:
        """Get a single document by ID."""
        conn = self._get_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM documents WHERE id = ?", (doc_id,))
        row = cursor.fetchone()
        conn.close()
        return dict(row) if row else None

    def update_document_status(self, doc_id: str, status: str, chunk_count: int = None) -> bool:
        """Update a document's processing status."""
        conn = self._get_connection()
        cursor = conn.cursor()

        if chunk_count is not None:
            cursor.execute(
                "UPDATE documents SET status = ?, chunk_count = ? WHERE id = ?",
                (status, chunk_count, doc_id),
            )
        else:
            cursor.execute(
                "UPDATE documents SET status = ? WHERE id = ?",
                (status, doc_id),
            )
        conn.commit()
        conn.close()
        return True

    def update_document_transcript(self, doc_id: str, transcript: str) -> bool:
        """Store the transcript for an audio document."""
        conn = self._get_connection()
        cursor = conn.cursor()
        cursor.execute(
            "UPDATE documents SET transcript = ? WHERE id = ?",
            (transcript, doc_id),
        )
        conn.commit()
        conn.close()
        return True

    def delete_document(self, doc_id: str) -> bool:
        """Delete a document."""
        conn = self._get_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
        conn.commit()
        conn.close()
        return cursor.rowcount > 0

    # === Chat History Operations ===

    def add_message(
        self,
        notebook_id: str,
        role: str,
        content: str,
        sources: List[Dict] = None,
    ) -> Dict:
        """Add a chat message."""
        msg_id = str(uuid.uuid4())[:8]
        now = datetime.utcnow().isoformat()

        conn = self._get_connection()
        cursor = conn.cursor()
        cursor.execute(
            """INSERT INTO messages 
               (id, notebook_id, role, content, sources, created_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (msg_id, notebook_id, role, content, json.dumps(sources or []), now),
        )
        conn.commit()
        conn.close()

        return {
            "id": msg_id,
            "notebook_id": notebook_id,
            "role": role,
            "content": content,
            "sources": sources or [],
            "created_at": now,
        }

    def get_chat_history(self, notebook_id: str, limit: int = 50) -> List[Dict]:
        """Get chat history for a notebook."""
        conn = self._get_connection()
        cursor = conn.cursor()
        cursor.execute(
            """SELECT * FROM messages 
               WHERE notebook_id = ? 
               ORDER BY created_at DESC 
               LIMIT ?""",
            (notebook_id, limit),
        )
        rows = cursor.fetchall()
        conn.close()

        messages = []
        for row in rows:
            msg = dict(row)
            msg["sources"] = json.loads(msg["sources"]) if msg["sources"] else []
            messages.append(msg)

        # Reverse to get chronological order
        messages.reverse()
        return messages

    def clear_chat_history(self, notebook_id: str) -> bool:
        """Clear all chat messages for a notebook."""
        conn = self._get_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM messages WHERE notebook_id = ?", (notebook_id,))
        conn.commit()
        conn.close()
        return cursor.rowcount > 0


# Global notebook manager instance
notebook_manager = NotebookManager()