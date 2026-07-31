import sqlite3
import hashlib
import json
import time
from dataclasses import asdict
from typing import Optional

from python.models import AnalysisResult, AnalysisMode


def _serialize_result(r: AnalysisResult) -> bytes:
    d = asdict(r)
    d["mode"] = r.mode.value
    return json.dumps(d, ensure_ascii=False).encode("utf-8")


def _deserialize_result(data: bytes) -> AnalysisResult:
    d = json.loads(data.decode("utf-8"))
    d["mode"] = AnalysisMode(d["mode"])
    from python.models import Finding
    d["findings"] = [Finding(**f) for f in d.get("findings", [])]
    return AnalysisResult(**d)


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
            return _deserialize_result(row[0])
        return None

    def set(self, code: str, mode: AnalysisMode, result: AnalysisResult, intent: Optional[str] = None):
        key = self._hash(code, mode, intent)
        result.from_cache = True
        self.conn.execute(
            "INSERT OR REPLACE INTO cache (key, result, created_at) VALUES (?, ?, ?)",
            (key, _serialize_result(result), time.time())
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
