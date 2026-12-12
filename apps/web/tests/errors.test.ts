import { describe, expect, it } from "vitest";
import { ApiError, describeError } from "../lib/client/api";

describe("describeError", () => {
  it("translates generic transport and authorization failures", () => {
    expect(describeError(new ApiError(0, "network_error", "offline"))).toMatch(/local server/i);
    expect(describeError(new ApiError(401, "unauthorized", "no session"))).toMatch(
      /session expired/i,
    );
    expect(describeError(new ApiError(403, "forbidden", "denied"))).toMatch(/role does not allow/i);
  });

  it("keeps specific server messages when they carry the real reason", () => {
    const message = "The last owner must keep permission to manage members";
    expect(describeError(new ApiError(409, "conflict", message))).toBe(message);
  });
});
