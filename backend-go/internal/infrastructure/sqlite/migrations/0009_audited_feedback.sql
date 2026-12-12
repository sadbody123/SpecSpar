CREATE TABLE feedback_reports (
    report_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL UNIQUE REFERENCES sessions(session_id) ON DELETE CASCADE,
    method_version TEXT NOT NULL,
    input_sha256 TEXT NOT NULL CHECK (length(input_sha256) = 64),
    created_at TEXT NOT NULL
);

CREATE TABLE feedback_items (
    report_id TEXT NOT NULL REFERENCES feedback_reports(report_id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    kind TEXT NOT NULL CHECK (kind IN ('move', 'highlight', 'risk', 'next_action')),
    move_code TEXT NOT NULL,
    rationale_code TEXT NOT NULL,
    turn_id TEXT NOT NULL,
    item_text TEXT NOT NULL,
    PRIMARY KEY (report_id, ordinal)
);

CREATE TABLE feedback_metrics (
    report_id TEXT NOT NULL REFERENCES feedback_reports(report_id) ON DELETE CASCADE,
    metric_code TEXT NOT NULL,
    metric_value INTEGER NOT NULL,
    PRIMARY KEY (report_id, metric_code)
);

CREATE TABLE feedback_annotations (
    annotation_id TEXT PRIMARY KEY,
    report_id TEXT NOT NULL REFERENCES feedback_reports(report_id) ON DELETE CASCADE,
    item_ordinal INTEGER NOT NULL,
    label TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE feedback_review_events (
    event_id TEXT PRIMARY KEY,
    report_id TEXT NOT NULL REFERENCES feedback_reports(report_id) ON DELETE CASCADE,
    protocol TEXT NOT NULL,
    created_at TEXT NOT NULL
);
