-- Keep only request identifiers/hashes after deletion. A delayed network retry
-- must not recreate materials the author already deleted.
CREATE TABLE rehearsal_deleted_requests (
    request_id TEXT PRIMARY KEY,
    request_hash TEXT NOT NULL
);
