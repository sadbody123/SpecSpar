CREATE TABLE audio_captures (
    capture_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('recording', 'ready', 'cancelled', 'deleted')),
    retention TEXT NOT NULL DEFAULT 'session' CHECK (retention = 'session'),
    temp_path TEXT NOT NULL,
    transcript TEXT NOT NULL DEFAULT '',
    engine TEXT NOT NULL DEFAULT '',
    confidence REAL NOT NULL DEFAULT 0 CHECK (confidence >= 0 AND confidence <= 1),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX idx_audio_captures_session
    ON audio_captures(session_id, created_at DESC);
