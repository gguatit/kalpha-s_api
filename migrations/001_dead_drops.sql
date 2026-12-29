-- Dead Drop 메시지 저장소 (1회 읽기 원자 처리: DELETE ... RETURNING)
CREATE TABLE IF NOT EXISTS dead_drops (
    id TEXT PRIMARY KEY,
    message TEXT NOT NULL,
    expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dead_drops_expires_at ON dead_drops(expires_at);
