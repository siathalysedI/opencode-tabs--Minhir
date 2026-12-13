import { expect, it } from "vitest";

import { resolveTabStatus } from "./tabStatus.js";

it("resolves execution state with user-attention precedence", () => {
  expect(
    resolveTabStatus({
      status: "idle",
      permissionCount: 0,
      questionCount: 0,
    }),
  ).toBeUndefined();
  expect(
    resolveTabStatus({
      status: "running",
      permissionCount: 0,
      questionCount: 0,
    }),
  ).toBe("busy");
  expect(
    resolveTabStatus({
      status: "running",
      permissionCount: 0,
      questionCount: 1,
    }),
  ).toBe("question");
  expect(
    resolveTabStatus({
      status: "running",
      permissionCount: 1,
      questionCount: 1,
    }),
  ).toBe("permission");
});
