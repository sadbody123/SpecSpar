import { expect, test } from "vitest";
import type { Issue, Session } from "../api/client";
import { translator } from "./i18n";
import { issueTask, needsReconfirmation, utf8Bytes } from "./workspaceState";

const t = translator("en");
const issue: Issue = {
  id: "i",
  question: "Crash window?",
  rationale: "Two writes",
  lens: "reliability",
  basis: "engineering_inference",
  evidence: [],
  created_revision: 1,
  status: "open",
  suggested_status: "resolved",
  assessment: "Outbox described",
  assessment_evidence: [],
  follow_up_used: false,
  history: [],
};
const session = { revision: 2, turns: [] } as unknown as Session;

test("model resolution advice remains an author task, not a resolved issue", () => {
  expect(issueTask(issue, session, t)).toBe("Your decision needed");
  expect(issue.status).toBe("open");
});

test("accepted risk in a prior revision requires confirmation even without new model advice", () => {
  const old = {
    ...issue,
    status: "accepted_risk",
    assessment: "",
    history: [
      {
        revision: 1,
        status: "accepted_risk",
        note: "temporary",
        at: "2026-10-30",
      },
    ],
  };
  expect(needsReconfirmation(old, 2)).toBe(true);
  expect(issueTask(old, session, t)).toBe("Confirm again");
  expect(
    needsReconfirmation(
      { ...old, history: [{ ...old.history[0], revision: 2 }] },
      2,
    ),
  ).toBe(false);
});

test("the response budget counts UTF-8 bytes instead of JavaScript characters", () => {
  expect(utf8Bytes("中".repeat(3000))).toBe(9000);
  expect(utf8Bytes("event_id")).toBe(8);
});
