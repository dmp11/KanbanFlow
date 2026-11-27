import { describe, it, expect } from "vitest";
import { hashToken } from "../auth.js";

describe("smoke", () => {
  it("hashToken is deterministic", () => {
    expect(hashToken("abc")).toBe(hashToken("abc"));
    expect(hashToken("abc")).not.toBe(hashToken("abcd"));
  });
});
