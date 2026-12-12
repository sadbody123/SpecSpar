import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DraftProvider, useDraft } from "./useDraft";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

function Editor({ id, initial = "" }: { id: string; initial?: string }) {
  const [value, setValue, saved] = useDraft(id, initial);
  return (
    <>
      <input
        aria-label="Draft"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <output>{saved ? "saved" : "not saved"}</output>
    </>
  );
}

test("drafts remain isolated while changing issues when storage is unavailable", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("quota");
  });
  const { rerender } = render(
    <DraftProvider>
      <Editor key="a" id="answer-a" />
    </DraftProvider>,
  );
  fireEvent.change(screen.getByLabelText("Draft"), {
    target: { value: "Answer to A" },
  });
  expect(screen.getByText("not saved")).toBeInTheDocument();
  rerender(
    <DraftProvider>
      <Editor key="b" id="answer-b" />
    </DraftProvider>,
  );
  expect(screen.getByLabelText("Draft")).toHaveValue("");
  fireEvent.change(screen.getByLabelText("Draft"), {
    target: { value: "Answer to B" },
  });
  rerender(
    <DraftProvider>
      <Editor key="a" id="answer-a" />
    </DraftProvider>,
  );
  expect(screen.getByLabelText("Draft")).toHaveValue("Answer to A");
  expect(screen.getByText("not saved")).toBeInTheDocument();
});

test("an intentionally empty revision survives remount instead of restoring its initial document", () => {
  const first = render(
    <DraftProvider>
      <Editor id="revision" initial="# Current" />
    </DraftProvider>,
  );
  fireEvent.change(screen.getByLabelText("Draft"), { target: { value: "" } });
  first.unmount();
  render(
    <DraftProvider>
      <Editor id="revision" initial="# Current" />
    </DraftProvider>,
  );
  expect(screen.getByLabelText("Draft")).toHaveValue("");
});

test("failure to access storage does not claim a persisted draft", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  render(
    <DraftProvider>
      <Editor id="revision" initial="# Current" />
    </DraftProvider>,
  );
  expect(screen.getByLabelText("Draft")).toHaveValue("# Current");
  expect(screen.getByText("not saved")).toBeInTheDocument();
});

test("the initial revised RFC is persisted before reporting a saved draft", () => {
  render(
    <DraftProvider>
      <Editor id="revision" initial="# Current" />
    </DraftProvider>,
  );
  expect(sessionStorage.getItem("revision")).toBe("# Current");
  expect(screen.getByText("saved")).toBeInTheDocument();
});
