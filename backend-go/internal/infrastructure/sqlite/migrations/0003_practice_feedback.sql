CREATE TABLE practice_feedback (
    feedback_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL UNIQUE REFERENCES sessions(session_id) ON DELETE CASCADE,
    method_version TEXT NOT NULL,
    learner_turn_count INTEGER NOT NULL CHECK (learner_turn_count >= 0),
    peer_turn_count INTEGER NOT NULL CHECK (peer_turn_count >= 0),
    question_turn_count INTEGER NOT NULL CHECK (question_turn_count >= 0),
    learner_character_count INTEGER NOT NULL CHECK (learner_character_count >= 0),
    summary_json TEXT NOT NULL CHECK (json_valid(summary_json)),
    created_at TEXT NOT NULL
);

CREATE INDEX idx_practice_feedback_session_created
    ON practice_feedback(session_id, created_at DESC);
