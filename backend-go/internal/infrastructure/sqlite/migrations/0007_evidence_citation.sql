CREATE TABLE content_packs (
    pack_id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL REFERENCES content_sources(source_id) ON DELETE CASCADE,
    pack_version TEXT NOT NULL CHECK (length(pack_version) = 64),
    manifest_sha256 TEXT NOT NULL CHECK (length(manifest_sha256) = 64),
    manifest_json TEXT NOT NULL CHECK (json_valid(manifest_json)),
    is_current INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0, 1)),
    created_at TEXT NOT NULL,
    UNIQUE (source_id, pack_version)
);

CREATE UNIQUE INDEX idx_content_packs_current
    ON content_packs(source_id) WHERE is_current = 1;

CREATE TABLE content_pack_chunks (
    pack_id TEXT NOT NULL REFERENCES content_packs(pack_id) ON DELETE CASCADE,
    chunk_id TEXT NOT NULL REFERENCES content_chunks(chunk_id) ON DELETE CASCADE,
    PRIMARY KEY (pack_id, chunk_id)
);

CREATE TABLE practice_evidence_snapshots (
    snapshot_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    is_current INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0, 1)),
    created_at TEXT NOT NULL,
    UNIQUE (session_id, snapshot_id)
);

CREATE UNIQUE INDEX idx_practice_evidence_snapshots_current
    ON practice_evidence_snapshots(session_id) WHERE is_current = 1;

-- Snapshot metadata and turn audit quotes intentionally have no source/pack FK:
-- their minimal historical records must survive deletion of live content.
CREATE TABLE practice_evidence_snapshot_sources (
    snapshot_id TEXT NOT NULL REFERENCES practice_evidence_snapshots(snapshot_id) ON DELETE CASCADE,
    source_id TEXT NOT NULL,
    source_title TEXT NOT NULL,
    source_sha256 TEXT NOT NULL CHECK (length(source_sha256) = 64),
    pack_id TEXT NOT NULL,
    pack_version TEXT NOT NULL CHECK (length(pack_version) = 64),
    PRIMARY KEY (snapshot_id, source_id)
);

CREATE TABLE practice_turn_evidence (
    session_id TEXT NOT NULL,
    turn_id TEXT NOT NULL,
    ordinal INTEGER NOT NULL CHECK (ordinal BETWEEN 0 AND 4),
    snapshot_id TEXT NOT NULL,
    source_id TEXT NOT NULL,
    source_title TEXT NOT NULL,
    source_sha256 TEXT NOT NULL CHECK (length(source_sha256) = 64),
    pack_id TEXT NOT NULL,
    pack_version TEXT NOT NULL CHECK (length(pack_version) = 64),
    chunk_id TEXT NOT NULL,
    chunk_version TEXT NOT NULL,
    text_sha256 TEXT NOT NULL CHECK (length(text_sha256) = 64),
    page_number INTEGER NOT NULL CHECK (page_number >= 0),
    paragraph_start INTEGER NOT NULL CHECK (paragraph_start > 0),
    paragraph_end INTEGER NOT NULL CHECK (paragraph_end >= paragraph_start),
    location_label TEXT NOT NULL,
    quote TEXT NOT NULL CHECK (length(quote) BETWEEN 1 AND 900),
    PRIMARY KEY (session_id, turn_id, ordinal),
    UNIQUE (session_id, turn_id, chunk_id),
    FOREIGN KEY (session_id, turn_id) REFERENCES turns(session_id, turn_id) ON DELETE CASCADE,
    FOREIGN KEY (session_id, snapshot_id) REFERENCES practice_evidence_snapshots(session_id, snapshot_id) ON DELETE CASCADE
);

CREATE INDEX idx_practice_turn_evidence_source
    ON practice_turn_evidence(source_id);

CREATE TABLE content_deletions (
    receipt_id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL UNIQUE,
    source_title TEXT NOT NULL,
    source_sha256 TEXT NOT NULL CHECK (length(source_sha256) = 64),
    object_path TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'completed')),
    retained_reference_count INTEGER NOT NULL DEFAULT 0 CHECK (retained_reference_count >= 0),
    purged_backup_count INTEGER NOT NULL DEFAULT 0 CHECK (purged_backup_count >= 0),
    error_code TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    completed_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX idx_content_deletions_status
    ON content_deletions(status, created_at);
