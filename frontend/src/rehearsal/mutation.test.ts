import { afterEach, expect, test } from "vitest";
import { APIError } from "../api/client";
import { sendMutation } from "./mutation";
afterEach(() => sessionStorage.clear());
test("lost response retains the original request and version after a refetch", async () => {
  const inputs: unknown[] = [];
  await expect(
    sendMutation(
      "reply",
      { expected_version: 2, text: "outbox" },
      async (input) => {
        inputs.push(input);
        throw new Error("network disconnected after commit");
      },
    ),
  ).rejects.toThrow();
  await sendMutation(
    "reply",
    { expected_version: 4, text: "outbox" },
    async (input) => {
      inputs.push(input);
      return true;
    },
  );
  expect(inputs[1]).toEqual(inputs[0]);
  expect(sessionStorage.getItem("reply")).toBeNull();
});
test("definite conflict allows a new submission against refreshed state", async () => {
  await expect(
    sendMutation("reply", { expected_version: 2, text: "outbox" }, async () => {
      throw new APIError("Conflict", 409);
    }),
  ).rejects.toThrow();
  const sent = await sendMutation(
    "reply",
    { expected_version: 4, text: "outbox" },
    async (input) => input,
  );
  expect(sent.expected_version).toBe(4);
});
