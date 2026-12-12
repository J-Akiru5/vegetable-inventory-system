"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import {
  type AssistantAction,
  MAX_ASSISTANT_ACTIONS,
  normalizeAssistantActions,
} from "@/lib/ai/actions";
import { ApiError, api, describeError } from "@/lib/client/api";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider?: string;
  local?: boolean;
  notice?: string | null;
  actions?: AssistantAction[];
}

export interface AssistantActionBatch {
  id: string;
  actions: AssistantAction[];
}

interface AssistantChatContextValue {
  messages: ChatMessage[];
  busy: boolean;
  error: string;
  ready: boolean;
  pending: AssistantActionBatch | null;
  send: (text: string) => Promise<void>;
  clear: () => void;
  runActions: (actions: AssistantAction[]) => void;
  acknowledge: (id: string) => void;
}

const AssistantChatContext = createContext<AssistantChatContextValue | null>(null);

function storageKey(orgId: string | undefined, userId: string | undefined): string {
  return `vis-chat:${orgId ?? "none"}:${userId ?? "anon"}`;
}

function newId(): string {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch {
    // Fall through to the timestamp id on older or restricted browsers.
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeStoredMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return [];
  const messages: ChatMessage[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (record.role !== "user" && record.role !== "assistant") continue;
    if (typeof record.content !== "string" || !record.content.trim()) continue;
    messages.push({
      id: typeof record.id === "string" && record.id ? record.id : newId(),
      role: record.role,
      content: record.content,
      ...(typeof record.provider === "string" ? { provider: record.provider } : {}),
      ...(typeof record.local === "boolean" ? { local: record.local } : {}),
      ...(record.notice === null || typeof record.notice === "string"
        ? { notice: record.notice }
        : {}),
      actions: normalizeAssistantActions(record.actions),
    });
  }
  return messages.slice(-40);
}

export function AssistantChatProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { t, locale } = useI18n();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [pending, setPending] = useState<AssistantActionBatch | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const busyRef = useRef(false);
  const generationRef = useRef(0);
  const key = useMemo(
    () => storageKey(session?.org?.id, session?.user.id),
    [session?.org?.id, session?.user.id],
  );
  const keyRef = useRef(key);
  keyRef.current = key;

  useEffect(() => {
    let stored: ChatMessage[] = [];
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) stored = normalizeStoredMessages(JSON.parse(raw));
    } catch {
      stored = [];
    }
    messagesRef.current = stored;
    generationRef.current += 1;
    setMessages(stored);
    setPending(null);
    setError("");
    setReady(true);
    setLoadedKey(key);
  }, [key]);

  useEffect(() => {
    if (!ready || loadedKey !== key) return;
    try {
      window.localStorage.setItem(key, JSON.stringify(messages.slice(-40)));
    } catch {
      // Chat history is a convenience; the ledger never depends on it.
    }
  }, [key, messages, ready, loadedKey]);

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setError("");
      const next: ChatMessage[] = [...messagesRef.current, { id: newId(), role: "user", content }];
      messagesRef.current = next;
      setMessages(next);
      const requestKey = keyRef.current;
      const requestGeneration = generationRef.current;
      try {
        const reply = await api.assistant(
          next.map(({ role, content: body }) => ({ role, content: body })),
          locale,
        );
        // A late reply must not leak into another organization's conversation
        // or repopulate a chat the user cleared while it was thinking.
        if (keyRef.current !== requestKey || generationRef.current !== requestGeneration) return;
        const actions = normalizeAssistantActions(reply.actions);
        const answer: ChatMessage = {
          id: newId(),
          role: "assistant",
          content: reply.content,
          provider: reply.provider,
          local: reply.local,
          notice: reply.notice,
          actions,
        };
        const withAnswer = [...next, answer];
        messagesRef.current = withAnswer;
        setMessages(withAnswer);
        if (actions.length > 0) {
          setPending({ id: answer.id, actions: actions.slice(0, MAX_ASSISTANT_ACTIONS) });
        }
      } catch (caught) {
        if (keyRef.current !== requestKey || generationRef.current !== requestGeneration) return;
        setError(
          caught instanceof ApiError && caught.status === 0
            ? t("error.network")
            : describeError(caught),
        );
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [locale, t],
  );

  const clear = useCallback(() => {
    messagesRef.current = [];
    generationRef.current += 1;
    setMessages([]);
    setError("");
    setPending(null);
  }, []);

  const runActions = useCallback((actions: AssistantAction[]) => {
    const normalized = normalizeAssistantActions(actions);
    if (normalized.length > 0) setPending({ id: newId(), actions: normalized });
  }, []);

  const acknowledge = useCallback((id: string) => {
    setPending((current) => (current?.id === id ? null : current));
  }, []);

  const value = useMemo<AssistantChatContextValue>(
    () => ({ messages, busy, error, ready, pending, send, clear, runActions, acknowledge }),
    [messages, busy, error, ready, pending, send, clear, runActions, acknowledge],
  );

  return <AssistantChatContext.Provider value={value}>{children}</AssistantChatContext.Provider>;
}

export function useAssistantChat(): AssistantChatContextValue {
  const value = useContext(AssistantChatContext);
  if (!value) throw new Error("useAssistantChat must be used inside AssistantChatProvider");
  return value;
}
