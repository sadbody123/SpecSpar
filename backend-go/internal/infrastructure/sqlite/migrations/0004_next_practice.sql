ALTER TABLE practice_plans
    ADD COLUMN focus_text TEXT NOT NULL DEFAULT '' CHECK (length(focus_text) <= 280);

ALTER TABLE practice_plans
    ADD COLUMN source_feedback_id TEXT REFERENCES practice_feedback(feedback_id) ON DELETE SET NULL;

CREATE UNIQUE INDEX idx_practice_plans_source_feedback
    ON practice_plans(source_feedback_id)
    WHERE source_feedback_id IS NOT NULL;

CREATE INDEX idx_practice_plans_scheduled
    ON practice_plans(status, scheduled_for, updated_at DESC)
    WHERE status = 'scheduled';
