import { APIError } from "../api/client";

// If a response is lost after the server commits, a refetch may advance the
// visible version. Retry the original body and key, not a new author turn.
export async function sendMutation<T extends { expected_version: number }, R>(
  key: string,
  body: T,
  send: (input: T & { request_id: string }) => Promise<R>,
): Promise<R> {
  const { expected_version: _, ...content } = body;
  const fingerprint = JSON.stringify(content);
  let pending: {
    fingerprint: string;
    body: T & { request_id: string };
  } | null = null;
  try {
    pending = JSON.parse(sessionStorage.getItem(key) || "null");
  } catch {
    /* corrupt draft */
  }
  if (pending?.fingerprint !== fingerprint)
    pending = {
      fingerprint,
      body: { ...body, request_id: crypto.randomUUID() },
    };
  sessionStorage.setItem(key, JSON.stringify(pending));
  try {
    const result = await send(pending.body);
    sessionStorage.removeItem(key);
    return result;
  } catch (error) {
    // A definite rejection did not commit; let a reviewed retry use the latest
    // version. Network/500 failures have unknown outcomes and retain the key.
    if (
      error instanceof APIError &&
      [400, 404, 409, 410, 412].includes(error.status)
    )
      sessionStorage.removeItem(key);
    throw error;
  }
}
