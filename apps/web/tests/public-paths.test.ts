import { describe, expect, it } from "vitest";
import {
  isPublicPath,
  isSafeNextPath,
  unauthenticatedDestination,
} from "../lib/public-paths";

describe("public paths", () => {
  it("keeps the welcome, login and offline pages public", () => {
    for (const path of ["/welcome", "/welcome/", "/login", "/offline"]) {
      expect(isPublicPath(path)).toBe(true);
    }
  });

  it("does not treat the dashboard or its children as public", () => {
    for (const path of ["/", "/inventory", "/settings/audit", "/welcome/secret"]) {
      expect(isPublicPath(path)).toBe(false);
    }
  });

  it("sends a signed-out root visit to the welcome page", () => {
    expect(unauthenticatedDestination("/")).toBe("/welcome");
  });

  it("sends other signed-out visits to login with the original local path", () => {
    expect(unauthenticatedDestination("/inventory")).toBe("/login?next=%2Finventory");
    expect(unauthenticatedDestination("/inventory", "?q=kale")).toBe(
      "/login?next=%2Finventory%3Fq%3Dkale",
    );
  });

  it("refuses paths that could become an open redirect", () => {
    expect(unauthenticatedDestination("//evil.example")).toBe("/login");
    expect(unauthenticatedDestination("/\\evil.example")).toBe("/login");
    expect(unauthenticatedDestination("/login/other")).toBe("/login");
  });

  it("only accepts safe local next values", () => {
    expect(isSafeNextPath("/")).toBe(true);
    expect(isSafeNextPath("/inventory?q=kale")).toBe(true);
    expect(isSafeNextPath("/settings/audit")).toBe(true);
    expect(isSafeNextPath("https://evil.example")).toBe(false);
    expect(isSafeNextPath("//evil.example")).toBe(false);
    expect(isSafeNextPath("/\\evil.example")).toBe(false);
    expect(isSafeNextPath("/login")).toBe(false);
    expect(isSafeNextPath("/login?next=%2Finventory")).toBe(false);
    expect(isSafeNextPath("/login#form")).toBe(false);
    expect(isSafeNextPath(null)).toBe(false);
  });
});
