import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { Issue, Session } from "../api/client";
import { IssueView } from "./IssueView";
import { DraftProvider } from "./useDraft";
import { translator } from "./i18n";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

test("model resolution advice cannot be mistaken for an author confirmation", () => {
  const issue: Issue = {
    id: "issue",
    question: "Can an event be lost?",
    rationale: "Check the commit boundary.",
    lens: "reliability",
    basis: "engineering_inference",
    evidence: [],
    created_revision: 1,
    status: "open",
    suggested_status: "resolved",
    assessment: "The outbox is now described.",
    assessment_evidence: [],
    follow_up_used: true,
    history: [],
  };
  const session = {
    id: "session",
    version: 2,
    revision: 2,
    turns: [],
    issues: [issue],
  } as unknown as Session;
  const mutate = vi.fn();
  render(
    <DraftProvider>
      <IssueView
        s={session}
        issue={issue}
        number={1}
        t={translator("en")}
        disabled={false}
        mutate={mutate}
        focus={vi.fn()}
      />
    </DraftProvider>,
  );
  expect(
    screen.getByRole("heading", {
      name: "Model suggestion：Addressed in the document",
    }),
  ).toBeVisible();
  expect(
    within(
      screen.getByRole("region", { name: "Model suggestion" }),
    ).queryByText("Resolved by author"),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText("Author-confirmed state")).toHaveValue("");
  expect(
    screen.getByRole("button", { name: "Confirm decision" }),
  ).toBeDisabled();
  expect(mutate).not.toHaveBeenCalled();
});
