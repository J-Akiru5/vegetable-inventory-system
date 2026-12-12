"use client";

import { Badge, Button, Input, Label, Select } from "@vis/ui";
import {
  Activity,
  Building2,
  CircleAlert,
  Database,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { PageEnter } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/page-header";
import { PaginationControl } from "@/components/ui/pagination";
import { api, describeError } from "@/lib/client/api";
import { formatDateTime, relativeTime } from "@/lib/client/format";
import type {
  AiProviderConfig,
  AiProvidersResponse,
  AuditResponse,
  MemberRole,
  OrganizationSummary,
  PlatformOverview,
  PlatformUser,
  PlatformUsersResponse,
  SessionMembership,
} from "@/lib/client/types";
import { usePaginationParams } from "@/lib/client/use-pagination";
import { useResource } from "@/lib/client/use-resource";
import type { MessageKey } from "@/lib/i18n";

type Tab = "overview" | "organizations" | "users" | "ai" | "audit";

const TABS: Array<{ id: Tab; key: MessageKey; icon: typeof Activity }> = [
  { id: "overview", key: "superadmin.overview", icon: Activity },
  { id: "organizations", key: "superadmin.organizations", icon: Building2 },
  { id: "users", key: "superadmin.users", icon: Users },
  { id: "ai", key: "superadmin.ai", icon: Sparkles },
  { id: "audit", key: "superadmin.audit", icon: ShieldCheck },
];

const ROLES: MemberRole[] = ["owner", "admin", "manager", "staff", "viewer"];

function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  icon: typeof Activity;
}) {
  return (
    <div className="border border-line bg-raised p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{label}</p>
        <Icon size={14} className="text-leaf" aria-hidden="true" />
      </div>
      <p className="num mt-2 text-2xl font-medium">{value}</p>
    </div>
  );
}

function statusTone(status: OrganizationSummary["status"]): "good" | "warn" | "neutral" {
  if (status === "active") return "good";
  if (status === "suspended") return "warn";
  return "neutral";
}

function PlatformAiPanel({
  organizations,
  onChanged,
}: {
  organizations: OrganizationSummary[];
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const [scope, setScope] = useState("");
  const [data, setData] = useState<AiProvidersResponse | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({
    id: undefined as string | undefined,
    provider: "openai" as AiProviderConfig["provider"],
    label: "OpenAI",
    model: "gpt-4o-mini",
    baseUrl: "https://api.openai.com/v1",
    apiKey: "",
    enabled: true,
    priority: "100",
  });
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState<Record<string, string>>({});

  const load = useCallback(async (orgId: string) => {
    setError("");
    try {
      setData(await api.platformAiProviders(orgId || undefined));
    } catch (caught) {
      setError(describeError(caught));
    }
  }, []);

  useEffect(() => {
    void load(scope);
  }, [load, scope]);

  const configs = scope ? (data?.organization ?? []) : (data?.platform ?? []);
  const catalog = data?.catalog ?? [];
  const selected = catalog.find((entry) => entry.id === form.provider);

  function startAdd() {
    setForm({
      id: undefined,
      provider: "openai",
      label: "OpenAI",
      model: "gpt-4o-mini",
      baseUrl: "https://api.openai.com/v1",
      apiKey: "",
      enabled: true,
      priority: "100",
    });
    setOpen(true);
    setNotice("");
  }

  function startEdit(config: AiProviderConfig) {
    setForm({
      id: config.id,
      provider: config.provider,
      label: config.label,
      model: config.model ?? "",
      baseUrl: config.baseUrl ?? "",
      apiKey: "",
      enabled: config.enabled,
      priority: String(config.priority),
    });
    setOpen(true);
    setNotice("");
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.savePlatformAiProvider({
        id: form.id,
        orgId: scope || null,
        provider: form.provider,
        label: form.label.trim() || undefined,
        model: form.model.trim() || null,
        baseUrl: form.baseUrl.trim() || null,
        apiKey: form.apiKey.trim() || undefined,
        enabled: form.enabled,
        priority: Number.parseInt(form.priority, 10) || 100,
      });
      setNotice(t("superadmin.saved"));
      setOpen(false);
      await load(scope);
      onChanged();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setSaving(false);
    }
  }

  async function test(config: AiProviderConfig) {
    setBusy(config.id);
    try {
      const response = await api.testPlatformAiProvider(config.id, scope || undefined);
      setResult((current) => ({
        ...current,
        [config.id]: t("settings.aiTestOk", { reply: response.reply }),
      }));
    } catch (caught) {
      setResult((current) => ({ ...current, [config.id]: describeError(caught) }));
    } finally {
      setBusy("");
    }
  }

  async function remove(config: AiProviderConfig) {
    if (!window.confirm(`${t("settings.aiDelete")} ${config.label}?`)) return;
    setBusy(config.id);
    try {
      await api.deletePlatformAiProvider(config.id, scope || undefined);
      await load(scope);
      onChanged();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="mt-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-full max-w-sm">
          <Label htmlFor="ai-scope">{t("superadmin.selectOrg")}</Label>
          <Select id="ai-scope" value={scope} onChange={(event) => setScope(event.target.value)}>
            <option value="">{t("superadmin.platformScope")}</option>
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </Select>
        </div>
        <Button onClick={startAdd}>
          <Plus size={15} />
          {t("settings.aiAdd")}
        </Button>
      </div>

      <p className="max-w-[80ch] text-[14px] leading-relaxed text-ink-soft">
        {t("superadmin.aiDescription")}
      </p>
      {error ? (
        <p role="alert" className="border border-beet/25 bg-beet/5 px-3 py-2 text-[14px] text-beet">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="border border-leaf/30 bg-leaf/5 px-3 py-2 text-[14px] text-leaf">{notice}</p>
      ) : null}

      {open ? (
        <form onSubmit={save} className="border border-line bg-raised p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[16px] font-semibold">
              {form.id ? t("common.edit") : t("settings.aiAdd")}
            </h3>
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="platform-ai-provider">{t("settings.aiProvider")}</Label>
              <Select
                id="platform-ai-provider"
                value={form.provider}
                onChange={(event) => {
                  const provider = event.target.value as AiProviderConfig["provider"];
                  const entry = catalog.find((candidate) => candidate.id === provider);
                  setForm({
                    ...form,
                    provider,
                    label: form.id ? form.label : (entry?.label ?? provider),
                    model: entry?.model ?? "",
                    baseUrl: entry?.baseUrl ?? "",
                  });
                }}
              >
                {catalog.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </Select>
              {selected ? (
                <p className="mt-1 text-[12.5px] text-ink-soft">{selected.description}</p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="platform-ai-label">{t("settings.aiLabel")}</Label>
              <Input
                id="platform-ai-label"
                value={form.label}
                onChange={(event) => setForm({ ...form, label: event.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="platform-ai-model">{t("settings.aiModel")}</Label>
              <Input
                id="platform-ai-model"
                value={form.model}
                onChange={(event) => setForm({ ...form, model: event.target.value })}
                className="num"
              />
            </div>
            <div>
              <Label htmlFor="platform-ai-priority">{t("settings.aiPriority")}</Label>
              <Input
                id="platform-ai-priority"
                inputMode="numeric"
                value={form.priority}
                onChange={(event) =>
                  setForm({ ...form, priority: event.target.value.replace(/\D/g, "") })
                }
                className="num"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="platform-ai-base">{t("settings.aiBaseUrl")}</Label>
              <Input
                id="platform-ai-base"
                value={form.baseUrl}
                onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
                className="num"
              />
            </div>
            <div>
              <Label htmlFor="platform-ai-key" hint={t("settings.aiApiKeyHint")}>
                {t("settings.aiApiKey")}
              </Label>
              <Input
                id="platform-ai-key"
                type="password"
                autoComplete="off"
                value={form.apiKey}
                onChange={(event) => setForm({ ...form, apiKey: event.target.value })}
                placeholder={form.id ? "••••••••" : "sk-…"}
                className="num"
              />
            </div>
            <label className="flex items-center gap-2 text-[14px] text-ink-soft">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
                className="h-4 w-4 accent-leaf"
              />
              {t("settings.aiEnabled")}
            </label>
          </div>
          <div className="mt-3">
            <Button type="submit" disabled={saving}>
              {saving ? t("common.saving") : t("settings.aiSave")}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="border border-line bg-raised">
        {configs.length === 0 ? (
          <p className="p-4 text-[14.5px] text-ink-soft">
            No provider in this scope. The assistant falls back to local, data-grounded answers.
          </p>
        ) : null}
        {configs.map((config) => (
          <div
            key={config.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 p-4 last:border-0"
          >
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-[15.5px] font-semibold">
                {config.label}
                <Badge tone="info">{config.provider}</Badge>
                {!config.enabled ? <Badge tone="neutral">{t("common.inactive")}</Badge> : null}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-ink-soft">
                <span className="num">{config.model ?? "default model"}</span>
                <span className="inline-flex items-center gap-1 font-mono text-[12px] text-muted">
                  <KeyRound size={11} />
                  {config.hasKey
                    ? t("settings.aiStored", { last4: config.keyLast4 ?? "" })
                    : t("settings.aiNoKey")}
                </span>
              </p>
              {result[config.id] ? (
                <p className="mt-1 text-[13px] text-ink-soft">{result[config.id]}</p>
              ) : null}
            </div>
            <div className="flex gap-1">
              <Button
                variant="ghost"
                size="sm"
                disabled={busy === config.id}
                onClick={() => void test(config)}
              >
                <Zap size={13} />
                {t("settings.aiTest")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={t("common.edit")}
                onClick={() => startEdit(config)}
              >
                <Pencil size={13} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy === config.id}
                aria-label={t("settings.aiDelete")}
                onClick={() => void remove(config)}
              >
                <Trash2 size={13} />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function UsersPanel({
  organizations,
  onChanged,
}: {
  organizations: OrganizationSummary[];
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const { session } = useAuth();
  const { page, pageSize, setPage, setPageSize } = usePaginationParams();
  const resource = useResource<PlatformUsersResponse>(
    `/api/platform/users?page=${page}&pageSize=${pageSize}`,
    () => api.platformUsers({ page, pageSize }),
  );
  const directoryResource = useResource<{ users: PlatformUser[] }>(
    "/api/platform/users?all=1",
    () => api.platformUserDirectory(),
  );
  const users = resource.data?.users ?? null;
  const pagination = resource.data?.pagination ?? null;
  const directory = directoryResource.data?.users ?? users ?? [];
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [attachForm, setAttachForm] = useState({
    userId: "",
    orgId: "",
    role: "staff" as MemberRole,
  });
  const [form, setForm] = useState({
    name: "",
    username: "",
    email: "",
    password: "",
    orgId: "",
    role: "staff" as MemberRole,
    platformAdmin: false,
  });

  const load = useCallback(async () => {
    setError("");
    resource.refresh();
    directoryResource.refresh();
  }, [resource.refresh, directoryResource.refresh]);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (
      !form.name.trim() ||
      !form.username.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ||
      form.password.length < 8
    ) {
      setError(t("members.formRequired"));
      return;
    }
    try {
      await api.createPlatformUser({
        name: form.name.trim(),
        username: form.username.trim().toLowerCase(),
        email: form.email.trim(),
        password: form.password,
        orgId: form.orgId || undefined,
        role: form.orgId ? form.role : undefined,
        platformAdmin: form.platformAdmin,
      });
      setNotice(t("superadmin.created"));
      setForm({
        name: "",
        username: "",
        email: "",
        password: "",
        orgId: "",
        role: "staff",
        platformAdmin: false,
      });
      setOpen(false);
      await load();
      onChanged();
    } catch (caught) {
      setError(describeError(caught));
    }
  }

  async function attachMember(event: React.FormEvent) {
    event.preventDefault();
    if (!attachForm.userId || !attachForm.orgId) return;
    setAttaching(true);
    setError("");
    setNotice("");
    try {
      await api.attachPlatformMembership(attachForm.userId, attachForm.orgId, attachForm.role);
      setNotice(t("superadmin.attached"));
      setAttachForm({ userId: "", orgId: "", role: "staff" });
      setAttachOpen(false);
      await load();
      onChanged();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setAttaching(false);
    }
  }

  async function detachMember(user: PlatformUser, membership: SessionMembership) {
    if (!window.confirm(t("superadmin.detachConfirm", { org: membership.orgName }))) {
      return;
    }
    setBusy(user.id);
    setError("");
    setNotice("");
    try {
      await api.detachPlatformMembership(user.id, membership.orgId);
      setNotice(t("superadmin.detached"));
      await load();
      onChanged();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy("");
    }
  }

  async function toggle(
    user: PlatformUser,
    patch: { isActive?: boolean; platformAdmin?: boolean },
  ) {
    setBusy(user.id);
    setError("");
    try {
      await api.updatePlatformUser({ id: user.id, ...patch });
      await load();
      onChanged();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="mt-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[70ch] text-[14px] text-ink-soft">
          Platform administrators can manage every organization. Tenant roles stay scoped to their
          own organization.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setAttachOpen((value) => !value)}>
            <Building2 size={15} />
            {t("superadmin.attachExisting")}
          </Button>
          <Button onClick={() => setOpen((value) => !value)}>
            <UserPlus size={15} />
            {t("superadmin.createUser")}
          </Button>
        </div>
      </div>

      {error || resource.error ? (
        <p role="alert" className="border border-beet/25 bg-beet/5 px-3 py-2 text-[14px] text-beet">
          {error || resource.error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="border border-leaf/30 bg-leaf/5 px-3 py-2 text-[14px] text-leaf"
        >
          {notice}
        </p>
      ) : null}

      {attachOpen ? (
        <form onSubmit={attachMember} className="border border-line bg-raised p-4">
          <p className="max-w-[70ch] text-[13.5px] leading-relaxed text-ink-soft">
            {t("superadmin.attachHint")}
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="attach-user">{t("superadmin.selectUser")}</Label>
              <Select
                id="attach-user"
                value={attachForm.userId}
                onChange={(event) => setAttachForm({ ...attachForm, userId: event.target.value })}
              >
                <option value="">{t("superadmin.selectUser")}</option>
                {directory
                  .filter((user) => user.isActive)
                  .map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name} · @{user.username}
                    </option>
                  ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="attach-org">{t("superadmin.assignOrg")}</Label>
              <Select
                id="attach-org"
                value={attachForm.orgId}
                onChange={(event) => setAttachForm({ ...attachForm, orgId: event.target.value })}
              >
                <option value="">{t("superadmin.noOrg")}</option>
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="attach-role">{t("members.role")}</Label>
              <Select
                id="attach-role"
                value={attachForm.role}
                onChange={(event) =>
                  setAttachForm({ ...attachForm, role: event.target.value as MemberRole })
                }
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {t(`role.${role}` as MessageKey)}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <Button type="submit" disabled={attaching || !attachForm.userId || !attachForm.orgId}>
              {t("superadmin.attach")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setAttachOpen(false)}>
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      ) : null}

      {open ? (
        <form onSubmit={create} className="border border-line bg-raised p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="new-user-name">{t("members.name")}</Label>
              <Input
                id="new-user-name"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="new-user-username">{t("members.username")}</Label>
              <Input
                id="new-user-username"
                value={form.username}
                onChange={(event) => setForm({ ...form, username: event.target.value })}
                className="num"
              />
            </div>
            <div>
              <Label htmlFor="new-user-email">{t("members.email")}</Label>
              <Input
                id="new-user-email"
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="new-user-password" hint="8+ characters">
                {t("members.password")}
              </Label>
              <Input
                id="new-user-password"
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="new-user-org">{t("superadmin.assignOrg")}</Label>
              <Select
                id="new-user-org"
                value={form.orgId}
                onChange={(event) => setForm({ ...form, orgId: event.target.value })}
              >
                <option value="">{t("superadmin.noOrg")}</option>
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="new-user-role">{t("members.role")}</Label>
              <Select
                id="new-user-role"
                value={form.role}
                disabled={!form.orgId}
                onChange={(event) => setForm({ ...form, role: event.target.value as MemberRole })}
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {t(`role.${role}` as MessageKey)}
                  </option>
                ))}
              </Select>
            </div>
            <label className="flex items-center gap-2 text-[14px] text-ink-soft">
              <input
                type="checkbox"
                checked={form.platformAdmin}
                onChange={(event) => setForm({ ...form, platformAdmin: event.target.checked })}
                className="h-4 w-4 accent-leaf"
              />
              {t("superadmin.platformAdmin")}
            </label>
          </div>
          <div className="mt-3 flex gap-2">
            <Button type="submit">{t("superadmin.createUser")}</Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="border border-line bg-raised">
        {!users && !resource.error ? (
          <p className="p-4 text-[14px] text-muted">{t("common.loading")}</p>
        ) : null}
        {users?.map((user) => {
          const self = user.id === session?.user.id;
          return (
            <div
              key={user.id}
              className="grid gap-3 border-b border-line/70 p-4 last:border-0 sm:grid-cols-[1.4fr_1.2fr_auto] sm:items-center"
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-[15.5px] font-semibold">
                  {user.name}
                  {self ? <Badge tone="info">{t("common.you")}</Badge> : null}
                  {user.platformAdmin ? (
                    <Badge tone="good">{t("superadmin.platformAdmin")}</Badge>
                  ) : null}
                  {!user.isActive ? <Badge tone="warn">{t("common.inactive")}</Badge> : null}
                </p>
                <p className="mt-0.5 text-[13px] text-ink-soft">
                  @{user.username}
                  {user.email ? ` · ${user.email}` : ""}
                </p>
                <p className="mt-0.5 text-[12.5px] text-muted">
                  {user.lastLoginAt
                    ? `${t("members.lastLogin")}: ${formatDateTime(user.lastLoginAt)}`
                    : t("common.never")}
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                {user.memberships.map((membership) => (
                  <span
                    key={membership.orgId}
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-paper px-2 py-0.5 text-[12.5px] text-ink-soft"
                  >
                    {membership.orgName} · {t(`role.${membership.role}` as MessageKey)}
                    <button
                      type="button"
                      disabled={busy === user.id || (self && membership.orgId === session?.org?.id)}
                      onClick={() => void detachMember(user, membership)}
                      aria-label={`${t("superadmin.detach")} ${user.name} · ${membership.orgName}`}
                      className="rounded-full p-0.5 text-muted transition-colors hover:bg-beet/10 hover:text-beet disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
                {user.memberships.length === 0 ? (
                  <span className="text-[13px] text-muted">{t("superadmin.noOrg")}</span>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-1 sm:justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={self || busy === user.id}
                  onClick={() => void toggle(user, { isActive: !user.isActive })}
                >
                  {user.isActive ? t("superadmin.deactivate") : t("superadmin.activateUser")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={self || busy === user.id}
                  onClick={() => void toggle(user, { platformAdmin: !user.platformAdmin })}
                >
                  <ShieldCheck size={13} />
                  {user.platformAdmin ? t("superadmin.removeAdmin") : t("superadmin.makeAdmin")}
                </Button>
              </div>
            </div>
          );
        })}
        {pagination ? (
          <PaginationControl
            pagination={pagination}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            disabled={resource.loading}
            className="px-4 pb-3"
          />
        ) : null}
      </div>
    </div>
  );
}

function PlatformAuditPanel() {
  const { t } = useI18n();
  const { page, pageSize, setPage, setPageSize } = usePaginationParams();
  const resource = useResource<AuditResponse>(
    `/api/platform/audit?page=${page}&pageSize=${pageSize}`,
    () => api.platformAudit({ page, pageSize }),
  );
  const entries = resource.data?.entries ?? null;
  const pagination = resource.data?.pagination ?? null;

  return (
    <div className="mt-6 border border-line bg-raised">
      {resource.error ? (
        <p
          role="alert"
          className="border-b border-beet/25 bg-beet/5 px-3.5 py-2 text-[14px] text-beet"
        >
          {resource.error}
        </p>
      ) : null}
      {!entries && !resource.error ? (
        <p className="p-4 text-[14px] text-muted">{t("common.loading")}</p>
      ) : null}
      {entries?.length === 0 ? (
        <p className="p-4 text-[14px] text-muted">{t("superadmin.auditTitle")}</p>
      ) : null}
      {entries?.map((entry) => (
        <div
          key={entry.id}
          className="grid gap-1 border-b border-line/70 p-3.5 text-[14px] last:border-0 sm:grid-cols-[150px_1fr_auto] sm:items-center"
        >
          <span className="font-mono text-[12px] text-muted">
            {formatDateTime(entry.createdAt)}
          </span>
          <span>
            <span className="font-medium">{entry.actor}</span>{" "}
            <span className="text-ink-soft">{entry.action}</span>{" "}
            <span className="text-muted">
              {entry.entity}
              {entry.entityId ? ` · ${entry.entityId.slice(0, 8)}` : ""}
            </span>
          </span>
          <span className="text-[12.5px] text-muted">{entry.orgName ?? "Platform"}</span>
        </div>
      ))}
      {pagination ? (
        <PaginationControl
          pagination={pagination}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          disabled={resource.loading}
          className="px-3.5 pb-3"
        />
      ) : null}
    </div>
  );
}

export function SuperadminDashboard() {
  const { session } = useAuth();
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>("overview");
  const [data, setData] = useState<PlatformOverview | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [orgForm, setOrgForm] = useState({ name: "", slug: "", plan: "stall" });
  const [openOrg, setOpenOrg] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await api.platformOverview());
    } catch (caught) {
      setError(describeError(caught));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const organizations = useMemo(() => data?.organizations ?? [], [data]);

  async function createOrg(event: React.FormEvent) {
    event.preventDefault();
    if (!orgForm.name.trim()) return;
    setBusy("org");
    try {
      await api.createPlatformOrg({
        name: orgForm.name.trim(),
        slug: orgForm.slug.trim() || undefined,
        plan: orgForm.plan,
      });
      setNotice(t("superadmin.created"));
      setOrgForm({ name: "", slug: "", plan: "stall" });
      setOpenOrg(false);
      await load();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy("");
    }
  }

  async function changeOrg(org: OrganizationSummary, patch: { status?: string; plan?: string }) {
    setBusy(org.id);
    setError("");
    try {
      await api.updatePlatformOrg({ id: org.id, ...patch });
      await load();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy("");
    }
  }

  if (!session?.platformAdmin) {
    return (
      <PageEnter>
        <PageHeader eyebrow={t("superadmin.eyebrow")} title={t("common.permissionDenied")} />
      </PageEnter>
    );
  }

  return (
    <PageEnter>
      <PageHeader
        eyebrow={t("superadmin.eyebrow")}
        title={t("superadmin.title")}
        description={t("superadmin.description")}
        actions={
          <Button variant="secondary" onClick={() => void load()}>
            <RefreshCw size={15} />
            {t("common.refresh")}
          </Button>
        }
      />

      <div className="mt-5 flex flex-wrap gap-1 border-b border-line pb-2">
        {TABS.map((entry) => {
          const Icon = entry.icon;
          return (
            <button
              key={entry.id}
              type="button"
              aria-pressed={tab === entry.id}
              onClick={() => setTab(entry.id)}
              className={`flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-[14px] font-medium transition-colors ${
                tab === entry.id
                  ? "bg-leaf text-[color:var(--btn-primary-text)]"
                  : "text-ink-soft hover:bg-ink/5"
              }`}
            >
              <Icon size={13} />
              {t(entry.key)}
            </button>
          );
        })}
      </div>

      {error ? (
        <p
          role="alert"
          className="mt-4 border border-beet/25 bg-beet/5 px-3 py-2 text-[14px] text-beet"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="mt-4 border border-leaf/30 bg-leaf/5 px-3 py-2 text-[14px] text-leaf"
        >
          {notice}
        </p>
      ) : null}

      {!data ? <p className="mt-6 text-[14.5px] text-muted">{t("common.loading")}</p> : null}

      {data && tab === "overview" ? (
        <div className="mt-6 space-y-7">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label={t("superadmin.activeOrgs")}
              value={`${data.counts.activeOrganizations}/${data.counts.organizations}`}
              icon={Building2}
            />
            <StatCard label={t("superadmin.totalUsers")} value={data.counts.users} icon={Users} />
            <StatCard
              label={t("superadmin.totalProducts")}
              value={data.counts.products}
              icon={Database}
            />
            <StatCard
              label={t("superadmin.totalMovements")}
              value={data.counts.movements}
              icon={Activity}
            />
          </div>

          <Section eyebrow={t("superadmin.organizations")} title={t("superadmin.orgs")}>
            <div className="divide-y divide-line/70">
              {data.organizations.map((org) => (
                <div
                  key={org.id}
                  className="grid gap-2 py-3 sm:grid-cols-[1.5fr_0.7fr_0.7fr_0.8fr] sm:items-center"
                >
                  <div>
                    <p className="flex items-center gap-2 text-[15.5px] font-semibold">
                      {org.name}
                      <Badge tone={statusTone(org.status)}>
                        {t(`common.${org.status}` as "common.active")}
                      </Badge>
                    </p>
                    <p className="font-mono text-[12.5px] text-muted">/{org.slug}</p>
                  </div>
                  <p className="text-[13.5px] text-ink-soft">
                    {org.memberCount} {t("superadmin.members").toLowerCase()}
                  </p>
                  <p className="text-[13.5px] text-ink-soft">
                    {org.productCount} {t("superadmin.totalProducts").toLowerCase()}
                  </p>
                  <p className="text-[13px] text-muted">
                    {org.lastActivityAt
                      ? relativeTime(Date.parse(org.lastActivityAt))
                      : t("common.never")}
                  </p>
                </div>
              ))}
            </div>
          </Section>

          <Section eyebrow={t("superadmin.audit")} title={t("superadmin.auditTitle")}>
            <div className="space-y-2">
              {data.recentAudit.slice(0, 8).map((entry) => (
                <div key={entry.id} className="flex flex-wrap items-baseline gap-2 text-[13.5px]">
                  <span className="font-mono text-[11.5px] text-muted">
                    {formatDateTime(entry.createdAt)}
                  </span>
                  <span className="font-medium">{entry.actor}</span>
                  <span className="text-ink-soft">{entry.action}</span>
                  {entry.orgName ? <span className="text-muted">· {entry.orgName}</span> : null}
                </div>
              ))}
            </div>
          </Section>
        </div>
      ) : null}

      {data && tab === "organizations" ? (
        <div className="mt-6 space-y-5">
          <div className="flex justify-end">
            <Button onClick={() => setOpenOrg((value) => !value)}>
              <Plus size={15} />
              {t("superadmin.createOrg")}
            </Button>
          </div>
          {openOrg ? (
            <form onSubmit={createOrg} className="border border-line bg-raised p-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label htmlFor="org-name">{t("superadmin.orgName")}</Label>
                  <Input
                    id="org-name"
                    value={orgForm.name}
                    onChange={(event) => setOrgForm({ ...orgForm, name: event.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="org-slug">{t("superadmin.orgSlug")}</Label>
                  <Input
                    id="org-slug"
                    value={orgForm.slug}
                    onChange={(event) => setOrgForm({ ...orgForm, slug: event.target.value })}
                    placeholder="auto"
                    className="num"
                  />
                </div>
                <div>
                  <Label htmlFor="org-plan">{t("superadmin.plan")}</Label>
                  <Select
                    id="org-plan"
                    value={orgForm.plan}
                    onChange={(event) => setOrgForm({ ...orgForm, plan: event.target.value })}
                  >
                    <option value="stall">{t("superadmin.plan.stall")}</option>
                    <option value="market">{t("superadmin.plan.market")}</option>
                    <option value="network">{t("superadmin.plan.network")}</option>
                  </Select>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <Button type="submit" disabled={busy === "org"}>
                  {t("superadmin.createOrg")}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setOpenOrg(false)}>
                  {t("common.cancel")}
                </Button>
              </div>
            </form>
          ) : null}

          <div className="border border-line bg-raised">
            {organizations.map((org) => (
              <div
                key={org.id}
                className="grid gap-3 border-b border-line/70 p-4 last:border-0 lg:grid-cols-[1.5fr_0.8fr_0.8fr_auto] lg:items-center"
              >
                <div>
                  <p className="flex flex-wrap items-center gap-2 text-[15.5px] font-semibold">
                    {org.name}
                    <Badge tone={statusTone(org.status)}>
                      {t(`common.${org.status}` as "common.active")}
                    </Badge>
                    <Badge tone="info">
                      {t(`superadmin.plan.${org.plan}` as "superadmin.plan.stall")}
                    </Badge>
                  </p>
                  <p className="font-mono text-[12.5px] text-muted">/{org.slug}</p>
                  <p className="mt-1 flex flex-wrap gap-3 text-[13px] text-ink-soft">
                    <span>
                      {org.memberCount} {t("superadmin.members").toLowerCase()}
                    </span>
                    <span>
                      {org.productCount} {t("superadmin.totalProducts").toLowerCase()}
                    </span>
                    <span>
                      {org.movementCount} {t("superadmin.totalMovements").toLowerCase()}
                    </span>
                  </p>
                </div>
                <p className="text-[13px] text-muted">
                  {org.lastActivityAt
                    ? relativeTime(Date.parse(org.lastActivityAt))
                    : t("common.never")}
                </p>
                <p className="text-[13px] text-muted">
                  {t("common.since")} {formatDateTime(org.createdAt)}
                </p>
                <div className="flex flex-wrap gap-1 lg:justify-end">
                  {org.status === "active" ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy === org.id}
                      onClick={() => void changeOrg(org, { status: "suspended" })}
                    >
                      {t("superadmin.suspend")}
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy === org.id}
                      onClick={() => void changeOrg(org, { status: "active" })}
                    >
                      {t("superadmin.activate")}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy === org.id}
                    onClick={() => {
                      if (window.confirm(t("superadmin.archiveConfirm"))) {
                        void changeOrg(org, { status: "archived" });
                      }
                    }}
                  >
                    {t("superadmin.archive")}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {data && tab === "users" ? (
        <UsersPanel organizations={organizations} onChanged={load} />
      ) : null}

      {data && tab === "ai" ? (
        <PlatformAiPanel organizations={organizations} onChanged={load} />
      ) : null}

      {data && tab === "audit" ? <PlatformAuditPanel /> : null}

      <div className="mt-8 flex items-center gap-2 text-[13px] text-muted">
        <CircleAlert size={12} />
        Platform authority is separate from organization roles. Every change is written to the audit
        log.
      </div>
    </PageEnter>
  );
}
