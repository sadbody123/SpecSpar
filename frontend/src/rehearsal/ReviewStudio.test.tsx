import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import ReviewStudio from "./ReviewStudio";
import { createProblems, materialBytes } from "./CreateForm";
import { translator } from "./i18n";

const configured = {
  configured: true,
  endpoint: "http://127.0.0.1:11434/v1",
  model: "test-model",
  local_endpoint: true,
  warning: "",
};
const validDraft = {
  title: "Order delivery",
  goal: "Choose reliable delivery",
  constraints: "One database",
  primary: { name: "orders.md", markdown: "# Orders\n\nDeliver events." },
  attachments: [],
};
const json = (value: unknown) =>
  new Response(JSON.stringify(value), {
    headers: { "Content-Type": "application/json" },
  });
function view(path = "/new") {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
          },
        })
      }
    >
      <MemoryRouter initialEntries={[path]}>
        <ReviewStudio />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.clear();
});

test("unconfigured service cannot start generation and no key is requested by browser", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      json(
        url.endsWith("/config")
          ? { ...configured, configured: false, endpoint: "", model: "" }
          : [],
      ),
    ),
  );
  view();
  expect(await screen.findByText(/No model connected/)).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Start rehearsal" }),
  ).toBeDisabled();
  expect(document.querySelector("input[type=password]")).toBeNull();
});

test("configuration loading and failures never masquerade as an unconfigured model", async () => {
  let reject: (reason: unknown) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise<Response>((_, fail) => {
          reject = fail;
        }),
    ),
  );
  view();
  expect(screen.getByText("Loading model configuration…")).toBeInTheDocument();
  expect(screen.queryByText("No model connected")).not.toBeInTheDocument();
  reject(new TypeError("Network disconnected"));
  expect(
    await screen.findByText("Could not load model configuration"),
  ).toBeInTheDocument();
  expect(screen.queryByText("No model connected")).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Start rehearsal" }),
  ).toBeDisabled();
});

test("a failed history query shows recovery instead of an empty history", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("/config")) return json(configured);
      throw new TypeError("Offline");
    }),
  );
  view("/");
  expect(
    await screen.findByText(/Cannot reach the service/),
  ).toBeInTheDocument();
  expect(
    screen.queryByText("Your next design starts here."),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
});

test("UTF-8 budgets match the Go byte limits and include attachments", () => {
  const t = translator("en");
  expect(materialBytes("中😀")).toBe(7);
  expect(
    createProblems(
      {
        ...validDraft,
        primary: { name: "RFC.MD", markdown: "文".repeat(16000) },
      },
      t,
    ),
  ).toEqual({});
  const exceeded = createProblems(
    {
      ...validDraft,
      title: "题".repeat(67),
      goal: "文".repeat(1334),
      constraints: "文".repeat(2667),
      primary: { name: "a.md", markdown: "文".repeat(16000) },
      attachments: [{ name: "extra.md", markdown: "a" }],
    },
    t,
  );
  expect(exceeded.title).toContain("200 UTF-8");
  expect(exceeded.goal).toContain("4,000 UTF-8");
  expect(exceeded.constraints).toContain("8,000 UTF-8");
  expect(exceeded.markdown).toContain("48,000 UTF-8");
});

test("tab storage failure is visible and blocks unsafe creation before any POST", async () => {
  sessionStorage.setItem("studio-new-draft", JSON.stringify(validDraft));
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) =>
    json(configured),
  );
  vi.stubGlobal("fetch", fetcher);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Quota", "QuotaExceededError");
  });
  view();
  const user = userEvent.setup();
  await screen.findByText("Model endpoint configured");
  expect(screen.getByText(/Draft storage failed/)).toBeInTheDocument();
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Start rehearsal" }));
  expect(await screen.findByText(/Cannot start safely/)).toBeInTheDocument();
  expect(fetcher.mock.calls.some(([, init]) => init?.method === "POST")).toBe(
    false,
  );
});

test("unknown creation outcome retries the same request ID instead of creating another session", async () => {
  sessionStorage.setItem("studio-new-draft", JSON.stringify(validDraft));
  const bodies: { request_id: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/config")) return json(configured);
      if (init?.method === "POST") {
        bodies.push(JSON.parse(init.body as string));
        if (bodies.length === 1) throw new TypeError("Response lost");
        return json({ id: "restored-session" });
      }
      return json([]);
    }),
  );
  view();
  const user = userEvent.setup();
  await screen.findByText("Model endpoint configured");
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Start rehearsal" }));
  await screen.findByText(/Cannot reach the service/);
  await user.click(screen.getByRole("button", { name: "Start rehearsal" }));
  await waitFor(() => expect(bodies).toHaveLength(2));
  expect(bodies[1].request_id).toBe(bodies[0].request_id);
});

test("a changed destination refreshes configuration and requires fresh consent without losing the draft", async () => {
  sessionStorage.setItem("studio-new-draft", JSON.stringify(validDraft));
  const replacement = {
    ...configured,
    endpoint: "https://provider.example/v1",
    model: "updated-model",
    local_endpoint: false,
  };
  const requests: { expected_provider: unknown; request_id: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/config"))
        return json(requests.length ? replacement : configured);
      if (init?.method === "POST") {
        requests.push(JSON.parse(init.body as string));
        if (requests.length === 1)
          return new Response(JSON.stringify({ error: "Stale destination" }), {
            status: 412,
          });
        return json({ id: "confirmed" });
      }
      return json([]);
    }),
  );
  view();
  const user = userEvent.setup();
  await screen.findByText("Model endpoint configured");
  const consent = screen.getByRole("checkbox");
  const submit = screen.getByRole("button", { name: "Start rehearsal" });
  await user.click(consent);
  await user.click(submit);
  expect(await screen.findByRole("alert")).toHaveTextContent(/confirm again/);
  await waitFor(() =>
    expect(consent).toHaveAccessibleName(/updated-model.*provider\.example/),
  );
  expect(consent).not.toBeChecked();
  expect(submit).toBeDisabled();
  expect(screen.getByLabelText("RFC Markdown")).toHaveValue(
    validDraft.primary.markdown,
  );
  expect(requests).toHaveLength(1);
  expect(requests[0].expected_provider).toEqual({
    endpoint: configured.endpoint,
    model: configured.model,
  });
  await user.click(consent);
  await user.click(submit);
  await waitFor(() => expect(requests).toHaveLength(2));
  expect(requests[1].expected_provider).toEqual({
    endpoint: replacement.endpoint,
    model: replacement.model,
  });
  expect(requests[1].request_id).not.toBe(requests[0].request_id);
});

test("creation locks its source fields until the pending request is resolved", async () => {
  sessionStorage.setItem("studio-new-draft", JSON.stringify(validDraft));
  let complete: (response: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST")
        return new Promise<Response>((resolve) => {
          complete = resolve;
        });
      return json(url.endsWith("/config") ? configured : []);
    }),
  );
  view();
  const user = userEvent.setup();
  await screen.findByText("Model endpoint configured");
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Start rehearsal" }));
  expect(screen.getByLabelText("RFC Markdown")).toBeDisabled();
  expect(screen.getByLabelText("Rehearsal title")).toBeDisabled();
  expect(screen.getByRole("checkbox")).toBeDisabled();
  complete(json({ id: "saved-session" }));
  await screen.findByRole("heading", { name: "Your rehearsals" });
});
