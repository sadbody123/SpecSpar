import type { components } from "./schema";

export type Session = components["schemas"]["ReviewSession"];
export type Issue = components["schemas"]["Issue"];
export type Evidence = components["schemas"]["EvidenceRef"];
export type Source = components["schemas"]["DocumentRevision"];
export type Sample = components["schemas"]["Sample"];
export type Config = components["schemas"]["ProviderInfo"];
export type Summary = components["schemas"]["SessionSummary"];
export type CreateInput = components["schemas"]["CreateSession"];

export class APIError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new APIError(
      `The server returned an unreadable response (${response.status}). Check that the Go service is running.`,
      response.status,
    );
  }
  if (!response.ok)
    throw new APIError(
      data.error || `Request failed (${response.status})`,
      response.status,
    );
  return data as T;
}
export const api = {
  config: () => request<Config>("/config"),
  list: () => request<Summary[]>("/sessions"),
  get: (id: string) => request<Session>(`/sessions/${encodeURIComponent(id)}`),
  create: (body: CreateInput) => request<Session>("/sessions", "POST", body),
  reply: (id: string, body: components["schemas"]["Reply"]) =>
    request<Session>(`/sessions/${id}/replies`, "POST", body),
  revise: (id: string, body: components["schemas"]["RevisionInput"]) =>
    request<Session>(`/sessions/${id}/revisions`, "POST", body),
  confirm: (
    id: string,
    issue: string,
    body: components["schemas"]["ConfirmIssue"],
  ) => request<Session>(`/sessions/${id}/issues/${issue}`, "PATCH", body),
  cancel: (id: string) => request<Session>(`/sessions/${id}/cancel`, "POST"),
  retry: (id: string) => request<Session>(`/sessions/${id}/retry`, "POST"),
  remove: (id: string) =>
    request<{ deleted: boolean }>(`/sessions/${id}`, "DELETE"),
};
