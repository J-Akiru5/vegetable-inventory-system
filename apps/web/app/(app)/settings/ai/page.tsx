"use client";

import { Button, Input, Label, Select } from "@vis/ui";
import { CircleAlert, KeyRound, Pencil, Plus, Sparkles, Trash2, Zap } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { ErrorPanel, RowsSkeleton } from "@/components/ui/feedback";
import { PageEnter } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/page-header";
import { api, describeError } from "@/lib/client/api";
import type {
  AiProviderCatalogEntry,
  AiProviderConfig,
  AiProvidersResponse,
} from "@/lib/client/types";

interface FormState {
  id?: string;
  provider: AiProviderConfig["provider"];
  label: string;
  model: string;
  baseUrl: string;
  apiKey: string;
  apiKeyEnv: string;
  enabled: boolean;
  priority: string;
}

const EMPTY_FORM: FormState = {
  provider: "openai",
  label: "OpenAI",
  model: "gpt-4o-mini",
  baseUrl: "https://api.openai.com/v1",
  apiKey: "",
  apiKeyEnv: "",
  enabled: true,
  priority: "100",
};

function formFrom(config: AiProviderConfig): FormState {
  return {
    id: config.id,
    provider: config.provider,
    label: config.label,
    model: config.model ?? "",
    baseUrl: config.baseUrl ?? "",
    apiKey: "",
    apiKeyEnv: config.apiKeyEnv ?? "",
    enabled: config.enabled,
    priority: String(config.priority),
  };
}

export default function AiSettingsPage() {
  const { can } = useAuth();
  const { t } = useI18n();
  const [data, setData] = useState<AiProvidersResponse | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState("");
  const [testResult, setTestResult] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await api.aiProviders());
    } catch (caught) {
      setError(describeError(caught));
    }
  }, []);

  useEffect(() => {
    if (can("manage_ai")) void load();
  }, [can, load]);

  const catalog = data?.catalog ?? [];
  const selectedCatalog = useMemo(
    () => catalog.find((entry) => entry.id === form.provider),
    [catalog, form.provider],
  );

  function chooseProvider(provider: AiProviderConfig["provider"]) {
    const entry = catalog.find((candidate) => candidate.id === provider);
    setForm((current) => ({
      ...current,
      provider,
      label: current.id ? current.label : (entry?.label ?? provider),
      model: entry?.model ?? current.model,
      baseUrl: entry?.baseUrl ?? "",
    }));
  }

  function startAdd() {
    setForm(EMPTY_FORM);
    setOpen(true);
    setNotice("");
  }

  function startEdit(config: AiProviderConfig) {
    setForm(formFrom(config));
    setOpen(true);
    setNotice("");
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api.saveAiProvider({
        id: form.id,
        provider: form.provider,
        label: form.label.trim() || undefined,
        model: form.model.trim() || null,
        baseUrl: form.baseUrl.trim() || null,
        apiKey: form.apiKey.trim() || undefined,
        apiKeyEnv: form.apiKeyEnv.trim() || null,
        enabled: form.enabled,
        priority: Number.parseInt(form.priority, 10) || 100,
      });
      setNotice(t("settings.aiSaved"));
      setOpen(false);
      await load();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setSaving(false);
    }
  }

  async function remove(config: AiProviderConfig) {
    if (!window.confirm(`${t("settings.aiDelete")} ${config.label}?`)) return;
    setBusy(config.id);
    setError("");
    try {
      await api.deleteAiProvider(config.id);
      await load();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy("");
    }
  }

  async function test(config: AiProviderConfig) {
    setBusy(config.id);
    setTestResult((current) => ({ ...current, [config.id]: "…" }));
    try {
      const result = await api.testAiProvider(config.id);
      setTestResult((current) => ({
        ...current,
        [config.id]: t("settings.aiTestOk", { reply: result.reply }),
      }));
    } catch (caught) {
      setTestResult((current) => ({ ...current, [config.id]: describeError(caught) }));
    } finally {
      setBusy("");
    }
  }

  if (!can("manage_ai")) {
    return (
      <PageEnter>
        <PageHeader eyebrow={t("settings.ai")} title={t("common.permissionDenied")} />
        <div className="mt-6">
          <Link href="/settings">
            <Button variant="secondary">{t("nav.settings")}</Button>
          </Link>
        </div>
      </PageEnter>
    );
  }

  return (
    <PageEnter>
      <PageHeader
        eyebrow={t("settings.ai")}
        title={t("settings.aiTitle")}
        description={t("settings.aiDescription")}
        actions={
          <Button onClick={startAdd}>
            <Plus size={15} />
            {t("settings.aiAdd")}
          </Button>
        }
      />

      {data?.secretStorage === "app-secret" ? (
        <p className="mt-4 border border-carrot/25 bg-carrot/10 px-3 py-2 text-[12px] text-ink-soft">
          Keys are encrypted with APP_SECRET. Set a separate AI_SECRET_KEY before sharing this
          machine.
        </p>
      ) : null}
      {error ? (
        <div className="mt-5">
          <ErrorPanel title={t("error.generic")} message={error} onRetry={load} />
        </div>
      ) : null}
      {notice ? (
        <p className="mt-4 border border-leaf/30 bg-leaf/5 px-3 py-2 text-[12.5px] text-leaf">
          {notice}
        </p>
      ) : null}

      {open ? (
        <form onSubmit={save} className="mt-6 border border-line bg-raised p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold">
              <Sparkles size={16} className="text-leaf" />
              {form.id ? t("common.edit") : t("settings.aiAdd")}
            </h2>
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="ai-provider">{t("settings.aiProvider")}</Label>
              <Select
                id="ai-provider"
                value={form.provider}
                onChange={(event) =>
                  chooseProvider(event.target.value as AiProviderConfig["provider"])
                }
              >
                {catalog.map((entry: AiProviderCatalogEntry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </Select>
              {selectedCatalog ? (
                <p className="mt-1 text-[11px] text-ink-soft">{selectedCatalog.description}</p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="ai-label" hint={t("common.optional")}>
                {t("settings.aiLabel")}
              </Label>
              <Input
                id="ai-label"
                value={form.label}
                onChange={(event) => setForm({ ...form, label: event.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="ai-model">{t("settings.aiModel")}</Label>
              <Input
                id="ai-model"
                value={form.model}
                onChange={(event) => setForm({ ...form, model: event.target.value })}
                className="num"
              />
            </div>
            <div>
              <Label htmlFor="ai-priority">{t("settings.aiPriority")}</Label>
              <Input
                id="ai-priority"
                inputMode="numeric"
                value={form.priority}
                onChange={(event) =>
                  setForm({ ...form, priority: event.target.value.replace(/\D/g, "") })
                }
                className="num"
              />
            </div>
            <div className="sm:col-span-2">
              <Label
                htmlFor="ai-base-url"
                hint={selectedCatalog?.needsBaseUrl ? "Required" : "Optional"}
              >
                {t("settings.aiBaseUrl")}
              </Label>
              <Input
                id="ai-base-url"
                value={form.baseUrl}
                onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
                placeholder="https://api.openai.com/v1"
                className="num"
              />
            </div>
            <div>
              <Label htmlFor="ai-key" hint={t("settings.aiApiKeyHint")}>
                {t("settings.aiApiKey")}
              </Label>
              <Input
                id="ai-key"
                type="password"
                autoComplete="off"
                value={form.apiKey}
                onChange={(event) => setForm({ ...form, apiKey: event.target.value })}
                placeholder={form.id ? "••••••••" : "sk-…"}
                className="num"
              />
            </div>
            <div>
              <Label htmlFor="ai-env" hint={t("common.optional")}>
                {t("settings.aiEnv")}
              </Label>
              <Input
                id="ai-env"
                value={form.apiKeyEnv}
                onChange={(event) =>
                  setForm({ ...form, apiKeyEnv: event.target.value.toUpperCase() })
                }
                placeholder="OPENAI_API_KEY"
                className="num"
              />
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-[12.5px] text-ink-soft">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
                className="h-4 w-4 rounded border-line accent-leaf"
              />
              {t("settings.aiEnabled")}
            </label>
          </div>
          <p className="mt-4 border-t border-line pt-3 text-[11.5px] leading-relaxed text-muted">
            {t("settings.aiDescription")}
          </p>
          <div className="mt-4 flex gap-2">
            <Button type="submit" disabled={saving}>
              {saving ? t("common.saving") : t("settings.aiSave")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
          </div>
          {form.id ? (
            <p className="mt-3 text-[11px] text-muted">
              {data?.organization.find((entry) => entry.id === form.id)?.hasKey
                ? t("settings.aiStored", {
                    last4: data.organization.find((entry) => entry.id === form.id)?.keyLast4 ?? "",
                  })
                : t("settings.aiNoKey")}
            </p>
          ) : null}
        </form>
      ) : null}

      <Section
        eyebrow={t("superadmin.organizations")}
        title={t("settings.aiTitle")}
        className="mt-7"
      >
        {!data ? <RowsSkeleton rows={2} /> : null}
        {data?.organization.map((config) => (
          <div
            key={config.id}
            className="grid gap-3 border-b border-line/70 py-4 last:border-0 sm:grid-cols-[1.4fr_1fr_auto] sm:items-center"
          >
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold">
                {config.label}
                <span className="rounded-sm bg-sky/20 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-ink-soft">
                  {config.provider}
                </span>
                {!config.enabled ? (
                  <span className="text-[10px] uppercase tracking-[0.1em] text-muted">
                    {t("common.inactive")}
                  </span>
                ) : null}
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px] text-ink-soft">
                <span className="num">{config.model ?? "default model"}</span>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted">
                  <KeyRound size={11} />
                  {config.hasKey
                    ? t("settings.aiStored", { last4: config.keyLast4 ?? "" })
                    : t("settings.aiNoKey")}
                </span>
              </p>
              {testResult[config.id] ? (
                <p className="mt-1 text-[11px] text-ink-soft">{testResult[config.id]}</p>
              ) : null}
            </div>
            <div className="text-[11px] text-muted">
              {config.baseUrl ? <span className="num break-all">{config.baseUrl}</span> : null}
            </div>
            <div className="flex flex-wrap gap-1 sm:justify-end">
              <Button
                variant="ghost"
                size="sm"
                disabled={busy === config.id}
                onClick={() => void test(config)}
              >
                <Zap size={13} />
                {t("settings.aiTest")}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => startEdit(config)}>
                <Pencil size={13} />
                {t("common.edit")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy === config.id}
                onClick={() => void remove(config)}
              >
                <Trash2 size={13} />
              </Button>
            </div>
          </div>
        ))}
        {data && data.organization.length === 0 ? (
          <p className="py-4 text-[13px] text-ink-soft">
            No organization provider yet. The platform fallback below is used.
          </p>
        ) : null}
      </Section>

      <Section
        eyebrow={t("settings.platformFallback")}
        title={t("settings.readOnly")}
        className="mt-8"
      >
        {data?.platform.length === 0 ? (
          <p className="py-2 text-[13px] text-ink-soft">
            No platform provider is configured. The assistant still answers locally from the ledger.
          </p>
        ) : null}
        {data?.platform.map((config) => (
          <div
            key={config.id}
            className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 py-3 last:border-0"
          >
            <div>
              <p className="text-[13px] font-medium">{config.label}</p>
              <p className="text-[11px] text-muted">
                {config.provider} · {config.model ?? "default"} ·{" "}
                {config.hasKey
                  ? `${t("settings.aiStored", { last4: config.keyLast4 ?? "" })}`
                  : t("settings.aiNoKey")}
              </p>
            </div>
            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted">
              {t("settings.platformFallback")}
            </span>
          </div>
        ))}
      </Section>

      <div className="mt-8 flex items-center gap-2 text-[11.5px] text-ink-soft">
        <CircleAlert size={13} className="text-carrot" />
        The browser never receives the API key; requests go through the local server.
      </div>
    </PageEnter>
  );
}
