CREATE TABLE model_packs (
    pack_id TEXT PRIMARY KEY,
    role TEXT NOT NULL CHECK (role = 'discussion'),
    display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
    engine TEXT NOT NULL CHECK (engine = 'llama.cpp'),
    format TEXT NOT NULL CHECK (format = 'gguf'),
    license_name TEXT NOT NULL CHECK (length(license_name) BETWEEN 1 AND 80),
    sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
    relative_path TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('installed', 'active', 'unhealthy')),
    created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX idx_model_packs_active_role
    ON model_packs(role) WHERE status = 'active';

CREATE TABLE model_runs (
    run_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    pack_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('validated', 'rejected', 'fallback')),
    reason_code TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX idx_model_runs_session
    ON model_runs(session_id, created_at);
