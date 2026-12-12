"use client";

import { Button } from "@vis/ui";
import { Settings2, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { AssistantChat } from "@/components/assistant/assistant-chat";
import { useAssistantChat } from "@/components/assistant/assistant-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { PageEnter } from "@/components/ui/motion";
import { PageHeader } from "@/components/ui/page-header";

export default function AssistantPage() {
  const { can } = useAuth();
  const { t } = useI18n();
  const { messages, clear, send } = useAssistantChat();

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
              <Button variant="secondary" onClick={clear}>
                <Trash2 size={14} />
                {t("assistant.clear")}
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_300px]">
        <AssistantChat variant="page" />

        <aside className="hidden space-y-4 lg:block">
          <div className="rounded border border-line bg-raised p-4">
            <p className="font-mono text-[12px] uppercase tracking-[0.16em] text-muted">
              {t("assistant.eyebrow")}
            </p>
            <p className="mt-2 text-[14.5px] leading-relaxed text-ink-soft">
              {t("assistant.description")}
            </p>
          </div>
          <div className="rounded border border-line bg-raised p-4">
            <p className="font-mono text-[12px] uppercase tracking-[0.16em] text-muted">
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
            <p className="font-mono text-[12px] uppercase tracking-[0.16em] text-muted">
              {t("settings.aiProvider")}
            </p>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-soft">
              {can("manage_ai")
                ? t("settings.aiBody")
                : "An owner or admin configures the provider. Without a key, answers are computed locally from this organization's ledger."}
            </p>
          </div>
          <div className="rounded border border-line bg-raised p-4">
            <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
              <Sparkles size={11} />
              {t("assistant.open")}
            </p>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-soft">
              {t("assistant.dockHint")}
            </p>
          </div>
        </aside>
      </div>
    </PageEnter>
  );
}
