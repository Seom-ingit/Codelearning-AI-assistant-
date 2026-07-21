import sqlite3
import hashlib
import json
import time
import pickle
from typing import Optional

from python.models import AnalysisResult, AnalysisMode


class Cache:
    def __init__(self, db_path: str = "cache.db", ttl_seconds: int = 86400):
        self.db_path = db_path
        self.ttl = ttl_seconds
        self._conn = None

    @property
    def conn(self):
        if self._conn is None:
            self._conn = sqlite3.connect(self.db_path, check_same_thread=False)
            self._init_db()
        return self._conn

    def _init_db(self):
        self.conn.execute("""
            CREATE TABLE IF NOT EXISTS cache (
                key TEXT PRIMARY KEY,
                result BLOB,
                created_at REAL
            )
        """)
        self.conn.commit()

    def _hash(self, code: str, mode: AnalysisMode, intent: Optional[str] = None) -> str:
        data = f"{code}|{mode.value}|{intent or ''}"
        return hashlib.sha256(data.encode()).hexdigest()

    def get(self, code: str, mode: AnalysisMode, intent: Optional[str] = None) -> Optional[AnalysisResult]:
        key = self._hash(code, mode, intent)
        row = self.conn.execute(
            "SELECT result, created_at FROM cache WHERE key = ?", (key,)
        ).fetchone()
        if row and (time.time() - row[1]) < self.ttl:
            return pickle.loads(row[0])
        return None

    def set(self, code: str, mode: AnalysisMode, result: AnalysisResult, intent: Optional[str] = None):
        key = self._hash(code, mode, intent)
        result.from_cache = True
        self.conn.execute(
            "INSERT OR REPLACE INTO cache (key, result, created_at) VALUES (?, ?, ?)",
            (key, pickle.dumps(result), time.time())
        )
        self.conn.commit()

    def clear_expired(self):
        cutoff = time.time() - self.ttl
        self.conn.execute("DELETE FROM cache WHERE created_at < ?", (cutoff,))
        self.conn.commit()

    def close(self):
        if self._conn:
            self._conn.close()
            self._conn = None
