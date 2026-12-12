import type { MessageKey } from "../i18n/en";

/**
 * Shared assistant action protocol.
 *
 * This module is intentionally free of server-only and browser-only imports so
 * the API route, the client executor and the unit tests all validate against
 * exactly the same whitelist.
 */

/**
 * Whitelisted in-app routes. A navigate action may only reference one of these
 * exact paths; query strings, fragments, external URLs and unknown routes are
 * rejected during parsing.
 */
const ROUTE_DEFINITIONS = [
  { path: "/", labelKey: "nav.home", label: "Home" },
  { path: "/inventory", labelKey: "nav.inventory", label: "Inventory" },
  { path: "/receive", labelKey: "nav.receive", label: "Receive" },
  { path: "/movements", labelKey: "nav.movements", label: "Movements" },
  { path: "/reorder", labelKey: "nav.reorder", label: "Reorder" },
  { path: "/suppliers", labelKey: "nav.suppliers", label: "Suppliers" },
  { path: "/reports", labelKey: "nav.reports", label: "Reports" },
  { path: "/assistant", labelKey: "nav.assistant", label: "Assistant" },
  { path: "/more", labelKey: "nav.more", label: "More" },
  { path: "/settings", labelKey: "nav.settings", label: "Settings" },
  { path: "/settings/members", labelKey: "settings.members", label: "Members and roles" },
  { path: "/settings/ai", labelKey: "settings.ai", label: "AI assistant settings" },
  { path: "/settings/audit", labelKey: "settings.openAudit", label: "Audit trail" },
  { path: "/superadmin", labelKey: "nav.superadmin", label: "Super admin" },
] as const;

export type AssistantRoute = (typeof ROUTE_DEFINITIONS)[number]["path"];

/**
 * Stable `data-assistant-target` ids. These are the only ids the assistant may
 * point at; changing an id means updating the shared module and every element
 * that carries the attribute.
 */
const TARGET_DEFINITIONS = [
  { id: "nav-home", route: "/", labelKey: "nav.dashboard", label: "Dashboard" },
  { id: "nav-inventory", route: "/inventory", labelKey: "nav.inventory", label: "Inventory" },
  { id: "nav-receive", route: "/receive", labelKey: "nav.receive", label: "Receive" },
  { id: "nav-movements", route: "/movements", labelKey: "nav.movements", label: "Movements" },
  { id: "nav-reorder", route: "/reorder", labelKey: "nav.reorder", label: "Reorder" },
  { id: "nav-suppliers", route: "/suppliers", labelKey: "nav.suppliers", label: "Suppliers" },
  { id: "nav-reports", route: "/reports", labelKey: "nav.reports", label: "Reports" },
  { id: "nav-assistant", route: "/assistant", labelKey: "nav.assistant", label: "Assistant" },
  { id: "nav-more", route: "/more", labelKey: "nav.more", label: "More" },
  { id: "nav-settings", route: "/settings", labelKey: "nav.settings", label: "Settings" },
  {
    id: "nav-superadmin",
    route: "/superadmin",
    labelKey: "nav.superadmin",
    label: "Super admin",
  },
  { id: "global-search", route: null, labelKey: "common.search", label: "Search" },
  { id: "theme-toggle", route: null, labelKey: "settings.theme", label: "Theme" },
  {
    id: "receive-stock",
    route: "/receive",
    labelKey: "inventory.receiveStock",
    label: "Receive stock",
  },
  {
    id: "new-product",
    route: "/inventory",
    labelKey: "inventory.addProduct",
    label: "Add product",
  },
  {
    id: "settings-members",
    route: "/settings",
    labelKey: "settings.members",
    label: "Members and roles",
  },
  {
    id: "settings-ai",
    route: "/settings",
    labelKey: "settings.ai",
    label: "AI assistant settings",
  },
  {
    id: "settings-audit",
    route: "/settings",
    labelKey: "settings.openAudit",
    label: "Audit trail",
  },
] as const;

export type AssistantTargetId = (typeof TARGET_DEFINITIONS)[number]["id"];

export const ASSISTANT_ROUTES = ROUTE_DEFINITIONS;
export const ASSISTANT_TARGETS = TARGET_DEFINITIONS;

const ROUTE_PATHS = new Set<string>(ROUTE_DEFINITIONS.map((entry) => entry.path));
const TARGET_IDS = new Set<string>(TARGET_DEFINITIONS.map((entry) => entry.id));

/** Stable nav mapping used by the sidebar and the mobile tab bar. */
export const ASSISTANT_NAV_TARGETS: Record<string, AssistantTargetId> = {
  "/": "nav-home",
  "/inventory": "nav-inventory",
  "/receive": "nav-receive",
  "/movements": "nav-movements",
  "/reorder": "nav-reorder",
  "/suppliers": "nav-suppliers",
  "/reports": "nav-reports",
  "/assistant": "nav-assistant",
  "/more": "nav-more",
  "/settings": "nav-settings",
  "/superadmin": "nav-superadmin",
};

export function assistantNavTarget(path: string): AssistantTargetId | undefined {
  return ASSISTANT_NAV_TARGETS[path];
}

export function assistantRouteDefinition(path: AssistantRoute) {
  return ROUTE_DEFINITIONS.find((entry) => entry.path === path);
}

export function assistantTargetDefinition(target: AssistantTargetId) {
  return TARGET_DEFINITIONS.find((entry) => entry.id === target);
}

export type AssistantAction =
  | { type: "navigate"; path: AssistantRoute }
  | { type: "highlight"; target: AssistantTargetId };

export interface AssistantActionDescription {
  type: AssistantAction["type"];
  labelKey: MessageKey;
  label: string;
  route: AssistantRoute | null;
}

export const MAX_ASSISTANT_ACTIONS = 4;

const FENCE_PATTERN = /```([^\n`]*)\r?\n([\s\S]*?)```/g;

export interface ParsedAssistantReply {
  content: string;
  actions: AssistantAction[];
}

export function isAssistantRoute(value: unknown): value is AssistantRoute {
  return typeof value === "string" && ROUTE_PATHS.has(value);
}

export function isAssistantTargetId(value: unknown): value is AssistantTargetId {
  return typeof value === "string" && TARGET_IDS.has(value);
}

function actionKey(action: AssistantAction): string {
  return action.type === "navigate" ? `navigate:${action.path}` : `highlight:${action.target}`;
}

function dedupeActions(actions: AssistantAction[]): AssistantAction[] {
  const seen = new Set<string>();
  const result: AssistantAction[] = [];
  for (const action of actions) {
    const key = actionKey(action);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(action);
    if (result.length >= MAX_ASSISTANT_ACTIONS) break;
  }
  return result;
}

/**
 * Validate untrusted action payloads. Unknown types, external URLs, arbitrary
 * selectors and extra properties are dropped rather than passed through.
 */
export function normalizeAssistantActions(input: unknown): AssistantAction[] {
  if (!Array.isArray(input)) return [];
  const actions: AssistantAction[] = [];
  for (const entry of input.slice(0, MAX_ASSISTANT_ACTIONS * 3)) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const type = record.type;
    const path = record.path;
    const target = record.target;
    if (type === "navigate" && isAssistantRoute(path)) {
      actions.push({ type: "navigate", path });
    } else if (type === "highlight" && isAssistantTargetId(target)) {
      actions.push({ type: "highlight", target });
    }
  }
  return dedupeActions(actions);
}

function parseActionPayload(
  body: string,
  allowBareArray: boolean,
): { recognized: boolean; actions: AssistantAction[] } {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return { recognized: false, actions: [] };
  }

  const record =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  let list: unknown = null;
  if (Array.isArray(value)) {
    if (!allowBareArray) return { recognized: false, actions: [] };
    list = value;
  } else if (record && Array.isArray(record.actions)) {
    list = record.actions;
  } else if (
    record &&
    (record.type === "navigate" || record.type === "highlight") &&
    (record.path !== undefined || record.target !== undefined)
  ) {
    list = [record];
  }

  if (!list) return { recognized: false, actions: [] };
  return { recognized: true, actions: normalizeAssistantActions(list) };
}

/**
 * Remove an optional fenced JSON action block from a provider reply. Ordinary
 * text and ordinary JSON code blocks are preserved unchanged.
 */
export function parseAssistantReply(text: string): ParsedAssistantReply {
  if (!text.includes("```")) return { content: text.trim(), actions: [] };

  let content = text;
  const actions: AssistantAction[] = [];
  let recognizedBlock = false;
  const pattern = new RegExp(FENCE_PATTERN.source, "g");
  for (const match of text.matchAll(pattern)) {
    const info = match[1].trim().toLowerCase();
    const tagged = info === "assistant-actions" || info === "actions";
    const payload = parseActionPayload(match[2].trim(), tagged);
    if (!payload.recognized) continue;
    recognizedBlock = true;
    actions.push(...payload.actions);
    content = content.replace(match[0], "");
  }

  if (!recognizedBlock) {
    return { content: text.trim(), actions: [] };
  }
  content = content.replace(/\n{3,}/g, "\n\n").trim();
  return { content, actions: dedupeActions(actions) };
}

export function describeAssistantAction(
  action: AssistantAction,
): AssistantActionDescription | null {
  if (action.type === "navigate") {
    const route = assistantRouteDefinition(action.path);
    if (!route) return null;
    return { type: "navigate", labelKey: route.labelKey, label: route.label, route: route.path };
  }
  const target = assistantTargetDefinition(action.target);
  if (!target) return null;
  return {
    type: "highlight",
    labelKey: target.labelKey,
    label: target.label,
    route: target.route,
  };
}

const WHERE_WORDS = ["where", "saan", "diin", "asa"];
const COMMAND_WORDS = [
  "open",
  "go to",
  "go home",
  "goto",
  "show",
  "navigate",
  "take me",
  "bring me",
  "find",
  "buksan",
  "puntahan",
  "ipakita",
  "pakita",
  "hanapin",
  "pangitaa",
];
const DATA_QUESTION_WORDS = [
  "how much",
  "how many",
  "what is",
  "what are",
  "what's",
  "magkano",
  "pila",
  "ano ang",
  "why",
  "bakit",
  "when",
  "kailan",
  "low stock",
  "low on stock",
  "out of stock",
  "expires",
  "expiring",
  "expiry",
  "waste",
  "worth",
  "inventory value",
  "halaga",
  "presyo",
];

function includesAny(text: string, words: readonly string[]): boolean {
  return words.some((word) => text.includes(word));
}

/**
 * Deterministic intent routing for the no-provider fallback. It only returns a
 * whitelisted action; the normal data answers stay with localAnswer().
 */
export function localActionsForMessage(message: string): AssistantAction[] {
  const text = message.toLowerCase().replace(/\s+/g, " ").trim();
  if (!text) return [];

  const isWhere = includesAny(text, WHERE_WORDS);
  const isCommand = isWhere || includesAny(text, COMMAND_WORDS);
  if (!isCommand) return [];
  if (includesAny(text, DATA_QUESTION_WORDS) && !isWhere) return [];

  if (includesAny(text, ["member", "miyembro", "team member", "team members"])) {
    return isWhere
      ? [{ type: "highlight", target: "settings-members" }]
      : [{ type: "navigate", path: "/settings/members" }];
  }
  if (includesAny(text, ["ai setting", "ai settings", "api key", "provider", "model"])) {
    return isWhere
      ? [{ type: "highlight", target: "settings-ai" }]
      : [{ type: "navigate", path: "/settings/ai" }];
  }
  if (includesAny(text, ["audit", "activity log", "talaan"])) {
    return isWhere
      ? [{ type: "highlight", target: "settings-audit" }]
      : [{ type: "navigate", path: "/settings/audit" }];
  }
  if (includesAny(text, ["search", "hanap", "pangita"])) {
    return [{ type: "highlight", target: "global-search" }];
  }
  if (includesAny(text, ["theme", "dark mode", "light mode", "tema", "madilim", "maliwanag"])) {
    return [{ type: "highlight", target: "theme-toggle" }];
  }
  if (
    includesAny(text, [
      "new product",
      "add product",
      "create product",
      "dagdag produkto",
      "dugang produkto",
    ])
  ) {
    return [{ type: "highlight", target: "new-product" }];
  }
  if (includesAny(text, ["receive", "stock in", "delivery", "tanggap", "dawat"])) {
    return isWhere
      ? [{ type: "highlight", target: "receive-stock" }]
      : [{ type: "navigate", path: "/receive" }];
  }
  if (includesAny(text, ["reorder", "restock", "bilhin", "baklon"])) {
    return isWhere
      ? [{ type: "highlight", target: "nav-reorder" }]
      : [{ type: "navigate", path: "/reorder" }];
  }
  if (includesAny(text, ["supplier", "vendor", "tindero"])) {
    return isWhere
      ? [{ type: "highlight", target: "nav-suppliers" }]
      : [{ type: "navigate", path: "/suppliers" }];
  }
  if (includesAny(text, ["report", "analytics", "trend", "ulat"])) {
    return isWhere
      ? [{ type: "highlight", target: "nav-reports" }]
      : [{ type: "navigate", path: "/reports" }];
  }
  if (includesAny(text, ["movement", "activity", "history", "log", "galaw", "hulag"])) {
    return isWhere
      ? [{ type: "highlight", target: "nav-movements" }]
      : [{ type: "navigate", path: "/movements" }];
  }
  if (includesAny(text, ["inventory", "imbentaryo", "product list", "products", "produkto"])) {
    return isWhere
      ? [{ type: "highlight", target: "nav-inventory" }]
      : [{ type: "navigate", path: "/inventory" }];
  }
  if (includesAny(text, ["setting", "preference", "config", "kaayusan"])) {
    return isWhere
      ? [{ type: "highlight", target: "nav-settings" }]
      : [{ type: "navigate", path: "/settings" }];
  }
  if (includesAny(text, ["assistant", "chatbot", "chat"])) {
    return isWhere
      ? [{ type: "highlight", target: "nav-assistant" }]
      : [{ type: "navigate", path: "/assistant" }];
  }
  if (includesAny(text, ["dashboard", "home", "panel", "tahanan", "balay"])) {
    return isWhere
      ? [{ type: "highlight", target: "nav-home" }]
      : [{ type: "navigate", path: "/" }];
  }
  return [];
}

const PROMPT_ROUTES = ROUTE_DEFINITIONS.map((entry) => entry.path).join(", ");
const PROMPT_TARGETS = TARGET_DEFINITIONS.map((entry) => entry.id).join(", ");

/**
 * Appended to the provider system prompt. The model may only emit the fenced
 * block below; the server re-validates every value before the client sees it.
 */
export const ASSISTANT_ACTION_PROMPT = [
  "You can guide the interface with at most one fenced action block per reply.",
  "Use it only when the user asks to open a screen or to find a control.",
  "The block must use the assistant-actions tag and look exactly like this:",
  "```assistant-actions",
  '{"actions":[{"type":"navigate","path":"/inventory"}]}',
  "```",
  "The example is illustrative: include a block only when the user asked to open or find something.",
  "Allowed navigate paths:",
  PROMPT_ROUTES,
  "Allowed highlight targets:",
  PROMPT_TARGETS,
  "A highlight action may include navigate in the same array when the control lives on another screen.",
  "Never output other URLs, CSS selectors, JavaScript or extra keys. Never put prose inside the block.",
  "If no action is useful, omit the block entirely.",
].join("\n");
