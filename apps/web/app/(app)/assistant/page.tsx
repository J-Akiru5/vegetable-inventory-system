"use client";

import { Button } from "@vis/ui";
import { Bot, Send, Settings2, Sparkles, Trash2, User } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { PageEnter } from "@/components/ui/motion";
import { PageHeader } from "@/components/ui/page-header";
import { ApiError, api, describeError } from "@/lib/client/api";
import type { AssistantReply } from "@/lib/client/types";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  provider?: string;
  local?: boolean;
  notice?: string | null;
}

function storageKey(orgId: string | undefined, userId: string | undefined): string {
  return `vis-chat:${orgId ?? "none"}:${userId ?? "anon"}`;
}

export default function AssistantPage() {
  const { session, can } = useAuth();
  const { t, locale } = useI18n();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const key = useMemo(
    () => storageKey(session?.org?.id, session?.user.id),
    [session?.org?.id, session?.user.id],
  );

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(key);
      if (stored) setMessages(JSON.parse(stored) as ChatMessage[]);
    } catch {
      setMessages([]);
    }
    setReady(true);
  }, [key]);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(key, JSON.stringify(messages.slice(-40)));
    } catch {
      // Chat history is a convenience; the ledger never depends on it.
    }
  }, [key, messages, ready]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll follows the message list; the ref is stable.
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  async function send(text?: string) {
    const content = (text ?? input).trim();
    if (!content || busy) return;
    setError("");
    setInput("");
    const next: ChatMessage[] = [...messages, { role: "user", content }];
    setMessages(next);
    setBusy(true);
    try {
      const reply: AssistantReply = await api.assistant(
        next.map(({ role, content: body }) => ({ role, content: body })),
        locale,
      );
      setMessages([
        ...next,
        {
          role: "assistant",
          content: reply.content,
          provider: reply.provider,
          local: reply.local,
          notice: reply.notice,
        },
      ]);
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.status === 0
          ? t("error.network")
          : describeError(caught),
      );
    } finally {
      setBusy(false);
    }
  }

  if (!can("use_ai")) {
    return (
      <PageEnter>
        <PageHeader eyebrow={t("assistant.eyebrow")} title={t("common.permissionDenied")} />
      </PageEnter>
    );
  }

  return (
    <PageEnter>
      <PageHeader
        eyebrow={t("assistant.eyebrow")}
        title={t("assistant.title")}
        description={t("assistant.description")}
        actions={
          <>
            {can("manage_ai") ? (
              <Link href="/settings/ai">
                <Button variant="ghost">
                  <Settings2 size={15} />
                  {t("settings.ai")}
                </Button>
              </Link>
            ) : null}
            {messages.length > 0 ? (
              <Button variant="secondary" onClick={() => setMessages([])}>
                <Trash2 size={14} />
                {t("assistant.clear")}
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_300px]">
        <section
          className="mb-20 flex min-h-[48dvh] flex-col rounded border border-line bg-raised lg:mb-0 lg:min-h-[58dvh]"
          aria-label={t("assistant.title")}
        >
          <div
            role="log"
            aria-live="polite"
            aria-relevant="additions text"
            className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5"
          >
            {messages.length === 0 ? (
              <div className="flex h-full min-h-[34dvh] flex-col items-center justify-center px-4 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-leaf/10 text-leaf">
                  <Sparkles size={22} />
                </span>
                <p className="mt-3 font-display text-xl tracking-[-0.01em]">
                  {t("assistant.empty")}
                </p>
                <p className="mt-1 max-w-sm text-[15px] text-ink-soft">
                  {t("assistant.emptyBody")}
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {[1, 2, 3, 4].map((index) => (
                    <button
                      key={index}
                      type="button"
                      onClick={() =>
                        void send(t(`assistant.suggest${index}` as "assistant.suggest1"))
                      }
                      className="rounded-full border border-line bg-paper px-3 py-1.5 text-[13.5px] text-ink-soft transition hover:border-leaf/40 hover:text-ink"
                    >
                      {t(`assistant.suggest${index}` as "assistant.suggest1")}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {messages.map((message, index) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: chat turns are append-only within a session.
                key={`${message.role}-${index}`}
                className={`flex gap-2.5 ${message.role === "user" ? "justify-end" : ""}`}
              >
                {message.role === "assistant" ? (
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-leaf/10 text-leaf">
                    <Bot size={15} />
                  </span>
                ) : null}
                <div
                  className={`max-w-[86%] rounded px-3.5 py-2.5 text-[15.5px] leading-relaxed ${
                    message.role === "user"
                      ? "bg-leaf text-[color:var(--btn-primary-text)]"
                      : "border border-line bg-paper text-ink"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{message.content}</p>
                  {message.role === "assistant" ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line/70 pt-1.5">
                      <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
                        {message.local
                          ? t("assistant.local")
                          : t("assistant.provider", { provider: message.provider ?? "AI" })}
                      </span>
                      {message.notice ? (
                        <span className="text-[12px] text-ink-soft">{message.notice}</span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                {message.role === "user" ? (
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-raised text-ink-soft">
                    <User size={14} />
                  </span>
                ) : null}
              </div>
            ))}

            {busy ? (
              <div role="status" className="flex items-center gap-2 text-[14px] text-ink-soft">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-leaf/10 text-leaf">
                  <Sparkles size={14} className="animate-pulse motion-reduce:animate-none" />
                </span>
                {t("assistant.thinking")}
              </div>
            ) : null}
            <div ref={endRef} />
          </div>

          {error ? (
            <p
              role="alert"
              className="border-t border-beet/25 bg-beet/5 px-4 py-2 text-[14px] text-beet"
            >
              {error}
            </p>
          ) : null}

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
            className="border-t border-line p-3 sm:p-4"
          >
            <div className="flex items-end gap-2">
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void send();
                  }
                }}
                rows={2}
                maxLength={4000}
                placeholder={t("assistant.placeholder")}
                aria-label={t("assistant.placeholder")}
                className="min-h-[44px] flex-1 resize-none rounded border border-line-strong bg-paper px-3 py-2 text-[15px] text-ink placeholder:text-muted focus:border-leaf focus:outline-none"
              />
              <Button type="submit" disabled={busy || !input.trim()} className="h-11">
                <Send size={15} />
                {t("assistant.send")}
              </Button>
            </div>
          </form>
        </section>

        <aside className="hidden space-y-4 lg:block">
          <div className="rounded border border-line bg-raised p-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
              {t("assistant.eyebrow")}
            </p>
            <p className="mt-2 text-[14.5px] leading-relaxed text-ink-soft">
              {t("assistant.description")}
            </p>
          </div>
          <div className="rounded border border-line bg-raised p-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
              {t("assistant.empty")}
            </p>
            <div className="mt-2 space-y-1.5">
              {[1, 2, 3, 4].map((index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => void send(t(`assistant.suggest${index}` as "assistant.suggest1"))}
                  className="block w-full rounded border border-line bg-paper px-2.5 py-2 text-left text-[13.5px] text-ink-soft transition hover:border-leaf/40 hover:text-ink"
                >
                  {t(`assistant.suggest${index}` as "assistant.suggest1")}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded border border-line bg-raised p-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
              {t("settings.aiProvider")}
            </p>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-soft">
              {can("manage_ai")
                ? t("settings.aiBody")
                : "An owner or admin configures the provider. Without a key, answers are computed locally from this organization's ledger."}
            </p>
          </div>
        </aside>
      </div>
    </PageEnter>
  );
}
