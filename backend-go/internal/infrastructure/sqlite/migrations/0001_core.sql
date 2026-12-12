CREATE TABLE app_metadata (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE learners (
    learner_id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json)),
    version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0)
);

CREATE TABLE sessions (
    session_id TEXT PRIMARY KEY,
    learner_id TEXT REFERENCES learners(learner_id) ON DELETE SET NULL,
    topic_id TEXT,
    phase TEXT NOT NULL,
    provider_name TEXT NOT NULL,
    runtime_profile_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    source_snapshot_hash TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json)),
    raw_legacy_json TEXT CHECK (raw_legacy_json IS NULL OR json_valid(raw_legacy_json)),
    version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0)
);

CREATE TABLE participants (
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    participant_id TEXT NOT NULL,
    display_name TEXT NOT NULL,
    role_type TEXT,
    team_id TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json)),
    PRIMARY KEY (session_id, participant_id)
);

CREATE TABLE turns (
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    turn_id TEXT NOT NULL,
    sequence_number INTEGER NOT NULL CHECK (sequence_number >= 0),
    speaker_role TEXT NOT NULL,
    participant_id TEXT,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL,
    input_mode TEXT NOT NULL DEFAULT 'text',
    metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json)),
    PRIMARY KEY (session_id, turn_id),
    UNIQUE (session_id, sequence_number),
    FOREIGN KEY (session_id, participant_id)
        REFERENCES participants(session_id, participant_id)
        ON DELETE RESTRICT
);

CREATE TABLE import_jobs (
    import_job_id TEXT PRIMARY KEY,
    source_root TEXT NOT NULL,
    source_manifest_hash TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed')),
    started_at TEXT NOT NULL,
    completed_at TEXT,
    error_code TEXT,
    counts_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(counts_json)),
    UNIQUE (source_root, source_manifest_hash)
);

CREATE INDEX idx_sessions_learner_updated
    ON sessions(learner_id, updated_at DESC);

CREATE INDEX idx_turns_session_sequence
    ON turns(session_id, sequence_number);

CREATE INDEX idx_import_jobs_status_started
    ON import_jobs(status, started_at DESC);
