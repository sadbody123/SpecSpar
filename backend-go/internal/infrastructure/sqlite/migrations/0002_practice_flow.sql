CREATE TABLE learning_goals (
    goal_id TEXT PRIMARY KEY,
    learner_id TEXT NOT NULL REFERENCES learners(learner_id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 80),
    description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 280),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0)
);

CREATE TABLE practice_plans (
    plan_id TEXT PRIMARY KEY,
    goal_id TEXT NOT NULL REFERENCES learning_goals(goal_id) ON DELETE CASCADE,
    session_id TEXT REFERENCES sessions(session_id) ON DELETE CASCADE,
    topic TEXT NOT NULL CHECK (length(trim(topic)) BETWEEN 1 AND 120),
    status TEXT NOT NULL CHECK (status IN ('scheduled', 'started', 'completed', 'cancelled')),
    scheduled_for TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0)
);

CREATE TABLE session_drafts (
    session_id TEXT PRIMARY KEY REFERENCES sessions(session_id) ON DELETE CASCADE,
    text TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0)
);

CREATE INDEX idx_learning_goals_learner_status_updated
    ON learning_goals(learner_id, status, updated_at DESC);

CREATE INDEX idx_practice_plans_goal_updated
    ON practice_plans(goal_id, updated_at DESC);

CREATE UNIQUE INDEX idx_practice_plans_one_started_goal
    ON practice_plans(goal_id)
    WHERE status = 'started';
