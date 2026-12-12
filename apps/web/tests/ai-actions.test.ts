import { describe, expect, it } from "vitest";
import {
  ASSISTANT_ROUTES,
  ASSISTANT_TARGETS,
  isAssistantRoute,
  isAssistantTargetId,
  localActionsForMessage,
  normalizeAssistantActions,
  parseAssistantReply,
} from "../lib/ai/actions";

describe("assistant action parser", () => {
  it("strips a fenced action block and keeps the prose", () => {
    const text = [
      "Inventory is the right place to check stock.",
      "",
      "```assistant-actions",
      '{"actions":[{"type":"navigate","path":"/inventory"}]}',
      "```",
    ].join("\n");
    const parsed = parseAssistantReply(text);
    expect(parsed.content).toBe("Inventory is the right place to check stock.");
    expect(parsed.actions).toEqual([{ type: "navigate", path: "/inventory" }]);
  });

  it("accepts a single action object inside the block", () => {
    const text = [
      "I will point to the button.",
      "```assistant-actions",
      '{"type":"highlight","target":"receive-stock"}',
      "```",
    ].join("\n");
    expect(parseAssistantReply(text).actions).toEqual([
      { type: "highlight", target: "receive-stock" },
    ]);
  });

  it("keeps ordinary text and ordinary JSON code blocks untouched", () => {
    const text = [
      "Here is the payload the API returns:",
      "```json",
      '{"products":[]}',
      "```",
      "Nothing else to do.",
    ].join("\n");
    const parsed = parseAssistantReply(text);
    expect(parsed.content).toBe(text);
    expect(parsed.actions).toEqual([]);
  });

  it("rejects external URLs, unknown routes, selectors and query strings", () => {
    const text = [
      "```assistant-actions",
      JSON.stringify({
        actions: [
          { type: "navigate", path: "https://evil.example/inventory" },
          { type: "navigate", path: "//evil.example" },
          { type: "navigate", path: "/admin" },
          { type: "navigate", path: "/inventory?q=evil" },
          { type: "highlight", target: "#root" },
          { type: "highlight", target: "document.body" },
          { type: "navigate", path: "/inventory", onClick: "alert(1)" },
          { type: "highlight", target: "nav-inventory" },
        ],
      }),
      "```",
    ].join("\n");
    const parsed = parseAssistantReply(text);
    expect(parsed.actions).toEqual([
      { type: "navigate", path: "/inventory" },
      { type: "highlight", target: "nav-inventory" },
    ]);
    expect(parsed.actions[0]).not.toHaveProperty("onClick");
    expect(parsed.content).toBe("");
  });

  it("de-duplicates and caps the action list", () => {
    const actions = normalizeAssistantActions([
      { type: "navigate", path: "/inventory" },
      { type: "navigate", path: "/inventory" },
      { type: "navigate", path: "/reports" },
      { type: "highlight", target: "global-search" },
      { type: "navigate", path: "/settings" },
      { type: "navigate", path: "/suppliers" },
    ]);
    expect(actions).toHaveLength(4);
    expect(actions[0]).toEqual({ type: "navigate", path: "/inventory" });
    expect(actions[1]).toEqual({ type: "navigate", path: "/reports" });
    expect(actions[2]).toEqual({ type: "highlight", target: "global-search" });
    expect(actions[3]).toEqual({ type: "navigate", path: "/settings" });
  });

  it("keeps whitelists limited to same-origin app paths", () => {
    for (const route of ASSISTANT_ROUTES) {
      expect(route.path.startsWith("/")).toBe(true);
      expect(route.path.startsWith("//")).toBe(false);
      expect(isAssistantRoute(route.path)).toBe(true);
    }
    for (const target of ASSISTANT_TARGETS) {
      expect(isAssistantTargetId(target.id)).toBe(true);
    }
    expect(isAssistantRoute("/unknown")).toBe(false);
    expect(isAssistantTargetId("root")).toBe(false);
  });
});

describe("local intent parsing", () => {
  it("routes common open/command intents", () => {
    const routes = [
      ["open inventory", "/inventory"],
      ["show movements", "/movements"],
      ["open reorder", "/reorder"],
      ["open suppliers", "/suppliers"],
      ["open reports", "/reports"],
      ["open settings", "/settings"],
      ["open members", "/settings/members"],
      ["open audit trail", "/settings/audit"],
      ["open the assistant", "/assistant"],
    ] as const;
    for (const [message, path] of routes) {
      expect(localActionsForMessage(message)).toEqual([{ type: "navigate", path }]);
    }
  });

  it("points at controls for where/find questions", () => {
    const points = [
      ["where do I receive stock", "receive-stock"],
      ["where is the search button", "global-search"],
      ["where is the theme toggle", "theme-toggle"],
      ["where is the member button", "settings-members"],
      ["where is the new product button", "new-product"],
      ["where is the reorder link", "nav-reorder"],
      ["where are the reports", "nav-reports"],
    ] as const;
    for (const [message, target] of points) {
      expect(localActionsForMessage(message)).toEqual([{ type: "highlight", target }]);
    }
  });

  it("leaves data questions to the grounded local answer", () => {
    expect(localActionsForMessage("what is low on stock?")).toEqual([]);
    expect(localActionsForMessage("how much waste did we record?")).toEqual([]);
    expect(localActionsForMessage("show me the low stock")).toEqual([]);
    expect(localActionsForMessage("hello")).toEqual([]);
  });
});
