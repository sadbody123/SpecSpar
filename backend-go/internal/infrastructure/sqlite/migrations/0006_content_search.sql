CREATE TABLE content_sources_v6 (
    source_id TEXT PRIMARY KEY,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 240),
    original_name TEXT NOT NULL CHECK (length(original_name) BETWEEN 1 AND 260),
    source_format TEXT NOT NULL CHECK (source_format IN ('markdown', 'html', 'pdf')),
    media_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
    sha256 TEXT NOT NULL UNIQUE CHECK (length(sha256) = 64),
    object_path TEXT NOT NULL UNIQUE,
    character_count INTEGER NOT NULL CHECK (character_count > 0),
    page_count INTEGER NOT NULL DEFAULT 0 CHECK (page_count >= 0),
    parser_version TEXT NOT NULL CHECK (length(parser_version) BETWEEN 1 AND 64),
    imported_at TEXT NOT NULL
);

INSERT INTO content_sources_v6(
    source_id, title, original_name, source_format, media_type, size_bytes,
    sha256, object_path, character_count, page_count, parser_version, imported_at
)
SELECT
    source_id, title, original_name, source_format, media_type, size_bytes,
    sha256, object_path, character_count, 0,
    CASE source_format WHEN 'html' THEN 'html_stream_v1' ELSE 'text_v1' END,
    imported_at
FROM content_sources;

CREATE TABLE content_documents_v6 (
    source_id TEXT PRIMARY KEY REFERENCES content_sources_v6(source_id) ON DELETE CASCADE,
    normalized_text TEXT NOT NULL CHECK (length(normalized_text) > 0),
    character_count INTEGER NOT NULL CHECK (character_count > 0)
);

INSERT INTO content_documents_v6(source_id, normalized_text, character_count)
SELECT source_id, normalized_text, character_count FROM content_documents;

CREATE TABLE content_import_jobs_v6 (
    job_id TEXT PRIMARY KEY,
    file_name TEXT NOT NULL CHECK (length(file_name) BETWEEN 1 AND 260),
    status TEXT NOT NULL CHECK (status IN ('pending', 'completed', 'failed')),
    source_id TEXT REFERENCES content_sources_v6(source_id) ON DELETE SET NULL,
    duplicate INTEGER NOT NULL DEFAULT 0 CHECK (duplicate IN (0, 1)),
    error_code TEXT NOT NULL DEFAULT '',
    error_message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    finished_at TEXT NOT NULL DEFAULT ''
);

INSERT INTO content_import_jobs_v6(
    job_id, file_name, status, source_id, duplicate, error_code,
    error_message, created_at, finished_at
)
SELECT
    job_id, file_name, status, source_id, duplicate, error_code,
    error_message, created_at, finished_at
FROM content_import_jobs;

DROP TABLE content_documents;
DROP TABLE content_import_jobs;
DROP TABLE content_sources;

ALTER TABLE content_sources_v6 RENAME TO content_sources;
ALTER TABLE content_documents_v6 RENAME TO content_documents;
ALTER TABLE content_import_jobs_v6 RENAME TO content_import_jobs;

CREATE INDEX idx_content_sources_imported
    ON content_sources(imported_at DESC, source_id);

CREATE INDEX idx_content_import_jobs_status
    ON content_import_jobs(status, created_at DESC);

CREATE TABLE content_source_tags (
    source_id TEXT NOT NULL REFERENCES content_sources(source_id) ON DELETE CASCADE,
    tag TEXT NOT NULL CHECK (length(tag) BETWEEN 1 AND 24),
    normalized_tag TEXT NOT NULL CHECK (length(normalized_tag) BETWEEN 1 AND 24),
    created_at TEXT NOT NULL,
    PRIMARY KEY (source_id, normalized_tag)
);

CREATE INDEX idx_content_source_tags_normalized
    ON content_source_tags(normalized_tag, source_id);

CREATE TABLE content_chunks (
    chunk_rowid INTEGER PRIMARY KEY AUTOINCREMENT,
    chunk_id TEXT NOT NULL UNIQUE,
    source_id TEXT NOT NULL REFERENCES content_sources(source_id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    chunk_version TEXT NOT NULL CHECK (length(chunk_version) BETWEEN 1 AND 64),
    page_number INTEGER CHECK (page_number IS NULL OR page_number > 0),
    paragraph_start INTEGER NOT NULL CHECK (paragraph_start > 0),
    paragraph_end INTEGER NOT NULL CHECK (paragraph_end >= paragraph_start),
    location_label TEXT NOT NULL CHECK (length(location_label) BETWEEN 1 AND 80),
    chunk_text TEXT NOT NULL CHECK (length(chunk_text) > 0),
    text_sha256 TEXT NOT NULL CHECK (length(text_sha256) = 64),
    character_count INTEGER NOT NULL CHECK (character_count > 0),
    UNIQUE (source_id, chunk_version, ordinal)
);

CREATE INDEX idx_content_chunks_source
    ON content_chunks(source_id, ordinal);

CREATE VIRTUAL TABLE content_chunks_fts USING fts5(
    chunk_id UNINDEXED,
    source_id UNINDEXED,
    title_tokens,
    body_tokens,
    tokenize = 'unicode61 remove_diacritics 2'
);
