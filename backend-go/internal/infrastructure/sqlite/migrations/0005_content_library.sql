CREATE TABLE content_sources (
    source_id TEXT PRIMARY KEY,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 240),
    original_name TEXT NOT NULL CHECK (length(original_name) BETWEEN 1 AND 260),
    source_format TEXT NOT NULL CHECK (source_format IN ('markdown', 'html')),
    media_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
    sha256 TEXT NOT NULL UNIQUE CHECK (length(sha256) = 64),
    object_path TEXT NOT NULL UNIQUE,
    character_count INTEGER NOT NULL CHECK (character_count > 0),
    imported_at TEXT NOT NULL
);

CREATE TABLE content_documents (
    source_id TEXT PRIMARY KEY REFERENCES content_sources(source_id) ON DELETE CASCADE,
    normalized_text TEXT NOT NULL CHECK (length(normalized_text) > 0),
    character_count INTEGER NOT NULL CHECK (character_count > 0)
);

CREATE TABLE content_import_jobs (
    job_id TEXT PRIMARY KEY,
    file_name TEXT NOT NULL CHECK (length(file_name) BETWEEN 1 AND 260),
    status TEXT NOT NULL CHECK (status IN ('pending', 'completed', 'failed')),
    source_id TEXT REFERENCES content_sources(source_id) ON DELETE SET NULL,
    duplicate INTEGER NOT NULL DEFAULT 0 CHECK (duplicate IN (0, 1)),
    error_code TEXT NOT NULL DEFAULT '',
    error_message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    finished_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX idx_content_sources_imported
    ON content_sources(imported_at DESC, source_id);

CREATE INDEX idx_content_import_jobs_status
    ON content_import_jobs(status, created_at DESC);
