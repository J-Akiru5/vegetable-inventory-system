"use client";

import { Button, cn } from "@vis/ui";
import { ArrowUpRight, Bot, Crosshair, Send, Sparkles, User } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "@/components/providers/language-provider";
import { usePrefersReducedMotion } from "@/components/ui/motion";
import {
  type AssistantAction,
  describeAssistantAction,
  MAX_ASSISTANT_ACTIONS,
} from "@/lib/ai/actions";
import { type ChatMessage, useAssistantChat } from "./assistant-provider";

function ActionChips({ actions }: { actions: AssistantAction[] }) {
  const { t } = useI18n();
  const { runActions } = useAssistantChat();
  const visible = actions.slice(0, MAX_ASSISTANT_ACTIONS);
  if (visible.length === 0) return null;
  return (
    <fieldset
      className="mt-2 flex flex-wrap gap-1.5 border-x-0 border-b-0 border-t border-line/70 p-0 pt-2"
      aria-label={t("assistant.actionsLabel")}
    >
      {visible.map((action, index) => {
        const description = describeAssistantAction(action);
        if (!description) return null;
        const label = t(description.labelKey);
        return (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: action order is stable within a stored reply.
            key={`${action.type}-${index}`}
            type="button"
            onClick={() => runActions([action])}
            className="inline-flex min-h-[26px] items-center gap-1 rounded-full border border-leaf/30 bg-leaf/5 px-2.5 py-1 text-[12.5px] font-medium text-leaf transition-colors hover:bg-leaf/10"
          >
            {action.type === "navigate" ? (
              <ArrowUpRight size={11} aria-hidden="true" />
            ) : (
              <Crosshair size={11} aria-hidden="true" />
            )}
            {t(
              action.type === "navigate" ? "assistant.actionChipOpen" : "assistant.actionChipPoint",
              { target: label },
            )}
          </button>
        );
      })}
    </fieldset>
  );
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const { t } = useI18n();
  return (
    <div className={cn("flex gap-2.5", message.role === "user" && "justify-end")}>
      {message.role === "assistant" ? (
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-leaf/10 text-leaf">
          <Bot size={15} aria-hidden="true" />
        </span>
      ) : null}
      <div
        className={cn(
          "max-w-[86%] rounded px-3.5 py-2.5 text-[15.5px] leading-relaxed",
          message.role === "user"
            ? "bg-leaf text-[color:var(--btn-primary-text)]"
            : "border border-line bg-paper text-ink",
        )}
      >
        {message.content ? <p className="whitespace-pre-wrap">{message.content}</p> : null}
        {message.role === "assistant" ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line/70 pt-1.5">
            <span className="font-mono text-[12px] uppercase tracking-[0.1em] text-muted">
              {message.local
                ? t("assistant.local")
                : t("assistant.provider", { provider: message.provider ?? "AI" })}
            </span>
            {message.notice ? (
              <span className="text-[12px] text-ink-soft">{message.notice}</span>
            ) : null}
          </div>
        ) : null}
        {message.role === "assistant" && message.actions && message.actions.length > 0 ? (
          <ActionChips actions={message.actions} />
        ) : null}
      </div>
      {message.role === "user" ? (
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-raised text-ink-soft">
          <User size={14} aria-hidden="true" />
        </span>
      ) : null}
    </div>
  );
}

export function AssistantChat({ variant = "page" }: { variant?: "page" | "dock" }) {
  const { messages, busy, error, send } = useAssistantChat();
  const { t } = useI18n();
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const inputId = useId();
  const reduced = usePrefersReducedMotion();
  const dock = variant === "dock";

  // Scroll follows the message list; the ref itself is stable.
  // biome-ignore lint/correctness/useExhaustiveDependencies: message and busy changes drive the scroll.
  useEffect(() => {
    endRef.current?.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
      block: "end",
    });
  }, [messages, busy, reduced]);

  useEffect(() => {
    if (!dock) return;
    inputRef.current?.focus({ preventScroll: true });
  }, [dock]);

  function submit(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    setInput("");
    void send(content);
  }

  return (
    <section
      className={cn(
        "flex flex-col",
        dock
          ? "min-h-0 flex-1"
          : "mb-20 min-h-[48dvh] rounded border border-line bg-raised lg:mb-0 lg:min-h-[58dvh]",
      )}
      aria-label={t("assistant.title")}
    >
      <div
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
        aria-busy={busy}
        className={cn("flex-1 overflow-y-auto", dock ? "space-y-3 p-4" : "space-y-4 p-4 sm:p-5")}
      >
        {messages.length === 0 ? (
          <div
            className={cn(
              "flex flex-col items-center justify-center px-4 text-center",
              dock ? "py-6" : "h-full min-h-[34dvh]",
            )}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-leaf/10 text-leaf">
              <Sparkles size={22} aria-hidden="true" />
            </span>
            <p className="mt-3 font-display text-xl tracking-[-0.01em]">{t("assistant.empty")}</p>
            <p className="mt-1 max-w-sm text-[15px] text-ink-soft">{t("assistant.emptyBody")}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {[1, 2, 3, 4].map((index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => submit(t(`assistant.suggest${index}` as "assistant.suggest1"))}
                  className="min-h-[30px] rounded-full border border-line bg-paper px-3 py-1.5 text-[13.5px] text-ink-soft transition hover:border-leaf/40 hover:text-ink"
                >
                  {t(`assistant.suggest${index}` as "assistant.suggest1")}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}

        {busy ? (
          <div role="status" className="flex items-center gap-2 text-[14px] text-ink-soft">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-leaf/10 text-leaf">
              <Sparkles
                size={14}
                className="animate-pulse motion-reduce:animate-none"
                aria-hidden="true"
              />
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
          submit(input);
        }}
        className="border-t border-line p-3 sm:p-4"
      >
        <label htmlFor={inputId} className="sr-only">
          {t("assistant.placeholder")}
        </label>
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            id={inputId}
            data-assistant-input={dock ? "true" : undefined}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit(input);
              }
            }}
            rows={2}
            maxLength={4000}
            placeholder={t("assistant.placeholder")}
            className="min-h-[44px] flex-1 resize-none rounded border border-line-strong bg-paper px-3 py-2 text-[16px] text-ink placeholder:text-muted focus:border-leaf focus:outline-none"
          />
          <Button type="submit" disabled={busy || !input.trim()} className="h-11">
            <Send size={15} aria-hidden="true" />
            {t("assistant.send")}
          </Button>
        </div>
      </form>
    </section>
  );
}
