CREATE TABLE rehearsal_sessions (
 id TEXT PRIMARY KEY, version INTEGER NOT NULL, state TEXT NOT NULL,
 title TEXT NOT NULL, updated_at TEXT NOT NULL, revision INTEGER NOT NULL, status TEXT NOT NULL
);
CREATE TABLE rehearsal_requests (
 request_id TEXT PRIMARY KEY, request_hash TEXT NOT NULL,
 session_id TEXT NOT NULL REFERENCES rehearsal_sessions(id) ON DELETE CASCADE
);
CREATE VIRTUAL TABLE rehearsal_search USING fts5(session_id UNINDEXED, document_id UNINDEXED, block_id UNINDEXED, text, tokenize='unicode61');
CREATE TABLE rehearsal_deletions (session_id TEXT PRIMARY KEY, deleted_at TEXT NOT NULL);
