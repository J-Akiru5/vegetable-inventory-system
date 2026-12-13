"use client";

import { Button, Input, Label, Select } from "@vis/ui";
import { CircleAlert, Clock, Mail, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { ErrorPanel, RowsSkeleton } from "@/components/ui/feedback";
import { PageEnter } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/page-header";
import { api, describeError } from "@/lib/client/api";
import { formatDateTime } from "@/lib/client/format";
import type { Member, MemberPermissionState, MemberRole, Permission } from "@/lib/client/types";
import type { MessageKey } from "@/lib/i18n";

const ROLES: MemberRole[] = ["owner", "admin", "manager", "staff", "viewer"];
const PERMISSIONS: Permission[] = [
  "view_dashboard",
  "view_inventory",
  "view_movements",
  "view_reports",
  "record_movements",
  "manage_catalog",
  "manage_suppliers",
  "manage_settings",
  "manage_members",
  "manage_ai",
  "use_ai",
];

export default function MembersPage() {
  const { session, can, refresh: refreshAuth } = useAuth();
  const { t } = useI18n();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyUser, setBusyUser] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    username: "",
    email: "",
    password: "",
    role: "staff" as MemberRole,
  });
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [permissionsFor, setPermissionsFor] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<MemberPermissionState | null>(null);
  const [permissionBusy, setPermissionBusy] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await api.members();
      setMembers(response.members);
    } catch (caught) {
      setError(describeError(caught));
      setMembers([]);
    }
  }, []);

  useEffect(() => {
    if (can("manage_members")) void load();
  }, [can, load]);

  async function saveRole(member: Member, role: MemberRole) {
    setBusyUser(member.userId);
    setError("");
    setNotice("");
    try {
      await api.updateMemberRole(member.userId, role);
      setNotice(t("members.saved"));
      await load();
      if (member.userId === session?.user.id) await refreshAuth();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusyUser("");
    }
  }

  async function remove(member: Member) {
    if (!window.confirm(`${t("members.remove")} ${member.name}?`)) return;
    setBusyUser(member.userId);
    setError("");
    setNotice("");
    try {
      await api.removeMember(member.userId);
      setNotice(t("members.removed"));
      await load();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusyUser("");
    }
  }

  async function addMember(event: React.FormEvent) {
    event.preventDefault();
    setFormError("");
    if (
      !form.name.trim() ||
      !form.username.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ||
      form.password.length < 8
    ) {
      setFormError(t("members.formRequired"));
      return;
    }
    setSaving(true);
    try {
      await api.createMember({
        name: form.name.trim(),
        username: form.username.trim().toLowerCase(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
      });
      setForm({ name: "", username: "", email: "", password: "", role: "staff" });
      setAddOpen(false);
      setNotice(t("members.saved"));
      await load();
    } catch (caught) {
      setFormError(describeError(caught));
    } finally {
      setSaving(false);
    }
  }

  async function resetPassword(member: Member) {
    const password = window.prompt(t("members.passwordPrompt"));
    if (!password) return;
    if (password.length < 8) {
      setError(t("members.passwordPrompt"));
      return;
    }
    setBusyUser(member.userId);
    setError("");
    setNotice("");
    try {
      await api.resetMemberPassword(member.userId, password);
      setNotice(t("members.passwordReset"));
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusyUser("");
    }
  }

  async function openPermissions(member: Member) {
    if (permissionsFor === member.userId) {
      setPermissionsFor(null);
      setPermissionState(null);
      return;
    }
    setPermissionsFor(member.userId);
    setPermissionState(null);
    setError("");
    try {
      const response = await api.memberPermissions(member.userId);
      setPermissionState(response.permissions);
    } catch (caught) {
      setError(describeError(caught));
      setPermissionsFor(null);
    }
  }

  async function changePermission(member: Member, permission: Permission, checked: boolean) {
    if (!permissionState) return;
    const isDefault = permissionState.defaults.includes(permission);
    const state = checked ? (isDefault ? "default" : "grant") : isDefault ? "revoke" : "default";
    setPermissionBusy(permission);
    setError("");
    setNotice("");
    try {
      const response = await api.setMemberPermission(member.userId, permission, state);
      setPermissionState(response.permissions);
      if (member.userId === session?.user.id) await refreshAuth();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setPermissionBusy("");
    }
  }

  async function resetPermission(member: Member, permission: Permission) {
    setPermissionBusy(permission);
    setError("");
    try {
      const response = await api.setMemberPermission(member.userId, permission, "default");
      setPermissionState(response.permissions);
      if (member.userId === session?.user.id) await refreshAuth();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setPermissionBusy("");
    }
  }

  if (!can("manage_members")) {
    return (
      <PageEnter>
        <PageHeader eyebrow={t("members.title")} title={t("common.permissionDenied")} />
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
        eyebrow={t("members.title")}
        title={t("members.title")}
        description={t("members.description")}
        actions={
          <Button onClick={() => setAddOpen((value) => !value)}>
            <UserPlus size={15} />
            {t("members.add")}
          </Button>
        }
      />

      {addOpen ? (
        <form onSubmit={addMember} className="mt-6 border border-line bg-raised p-4 sm:p-5">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{t("members.addTitle")}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="member-name" hint={t("common.required")}>
                {t("members.name")}
              </Label>
              <Input
                id="member-name"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Maria Santos"
              />
            </div>
            <div>
              <Label htmlFor="member-username" hint={t("common.required")}>
                {t("members.username")}
              </Label>
              <Input
                id="member-username"
                value={form.username}
                onChange={(event) => setForm({ ...form, username: event.target.value })}
                placeholder="maria"
                autoComplete="off"
              />
            </div>
            <div>
              <Label htmlFor="member-email" hint={t("common.required")}>
                {t("members.email")}
              </Label>
              <Input
                id="member-email"
                type="email"
                autoComplete="off"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                placeholder="maria@stall.local"
              />
            </div>
            <div>
              <Label htmlFor="member-password" hint="8+ characters">
                {t("members.password")}
              </Label>
              <Input
                id="member-password"
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                placeholder="••••••••"
              />
            </div>
            <div>
              <Label htmlFor="member-role">{t("members.role")}</Label>
              <Select
                id="member-role"
                value={form.role}
                onChange={(event) => setForm({ ...form, role: event.target.value as MemberRole })}
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {t(`role.${role}` as MessageKey)}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          {formError ? (
            <p role="alert" className="mt-3 flex items-start gap-2 text-[14.5px] text-beet">
              <CircleAlert size={14} className="mt-0.5 shrink-0" />
              {formError}
            </p>
          ) : null}
          <div className="mt-4 flex gap-2">
            <Button type="submit" disabled={saving}>
              {saving ? t("common.saving") : t("members.add")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setAddOpen(false)}>
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      ) : null}

      {error ? (
        <div className="mt-6">
          <ErrorPanel title={t("error.generic")} message={error} onRetry={load} />
        </div>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="mt-4 border border-leaf/30 bg-leaf/5 px-3 py-2 text-[14.5px] text-leaf"
        >
          {notice}
        </p>
      ) : null}

      <Section eyebrow={t("members.title")} title={t("superadmin.members")} className="mt-7">
        {!members ? <RowsSkeleton rows={4} /> : null}
        {members?.map((member) => {
          const self = member.userId === session?.user.id;
          return (
            <div key={member.membershipId} className="border-b border-line/70 last:border-0">
              <div className="grid gap-3 py-4 sm:grid-cols-[1.4fr_0.8fr_0.8fr_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-[16px] font-semibold">
                    {member.name}
                    {self ? (
                      <span className="rounded-sm bg-leaf/10 px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.1em] text-leaf">
                        {t("common.you")}
                      </span>
                    ) : null}
                    {member.role === "owner" ? (
                      <ShieldCheck size={13} className="text-leaf" aria-label={t("role.owner")} />
                    ) : null}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[13.5px] text-ink-soft">
                    <span className="font-mono">@{member.username}</span>
                    {member.email ? (
                      <span className="inline-flex items-center gap-1">
                        <Mail size={11} />
                        {member.email}
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-[12.5px] text-muted">
                    <Clock size={11} />
                    {member.lastLoginAt
                      ? `${t("members.lastLogin")}: ${formatDateTime(member.lastLoginAt)}`
                      : t("common.never")}
                  </p>
                </div>
                <div>
                  <Select
                    id={`role-${member.userId}`}
                    aria-label={`${t("members.role")} — ${member.name}`}
                    value={member.role}
                    disabled={self || busyUser === member.userId}
                    onChange={(event) => void saveRole(member, event.target.value as MemberRole)}
                    className="h-9"
                  >
                    {ROLES.map((role) => (
                      <option key={role} value={role}>
                        {t(`role.${role}` as MessageKey)}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="text-[13px] text-muted">
                  {member.isActive ? t("common.active") : t("common.inactive")}
                </div>
                <div className="flex flex-wrap gap-1 sm:justify-end">
                  <Button variant="ghost" size="sm" onClick={() => void openPermissions(member)}>
                    <ShieldCheck size={14} />
                    {t("members.permissions")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busyUser === member.userId}
                    onClick={() => void resetPassword(member)}
                  >
                    {t("members.resetPassword")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={self || busyUser === member.userId}
                    onClick={() => void remove(member)}
                    title={t("members.remove")}
                  >
                    <Trash2 size={14} />
                    <span className="sr-only">{t("members.remove")}</span>
                  </Button>
                </div>
              </div>
              {permissionsFor === member.userId ? (
                <div className="border-t border-line/70 bg-paper/60 px-3 py-3">
                  <p className="text-[13.5px] leading-relaxed text-ink-soft">
                    {t("members.permissionHint")}
                  </p>
                  {!permissionState ? (
                    <p className="mt-2 text-[14px] text-muted">{t("common.loading")}</p>
                  ) : (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {PERMISSIONS.map((permission) => {
                        const override = permissionState.overrides.find(
                          (entry) => entry.permission === permission,
                        );
                        const isDefault = permissionState.defaults.includes(permission);
                        const checked = permissionState.effective.includes(permission);
                        const label = t(`permission.${permission}` as MessageKey);
                        return (
                          <div
                            key={permission}
                            className="flex items-center justify-between gap-2 rounded border border-line/70 bg-raised px-2.5 py-2"
                          >
                            <label className="flex min-w-0 items-center gap-2 text-[14px] text-ink-soft">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={permissionBusy === permission}
                                onChange={(event) =>
                                  void changePermission(member, permission, event.target.checked)
                                }
                                className="h-4 w-4 shrink-0 accent-leaf"
                              />
                              <span className="truncate">{label}</span>
                            </label>
                            {override ? (
                              <button
                                type="button"
                                onClick={() => void resetPermission(member, permission)}
                                className="shrink-0 font-mono text-[11px] uppercase tracking-[0.08em] text-muted underline-offset-2 hover:text-ink hover:underline"
                                title={t("members.permissionReset")}
                              >
                                {t(
                                  override.state === "grant"
                                    ? "members.permissionGranted"
                                    : "members.permissionRevoked",
                                )}
                              </button>
                            ) : (
                              <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                                {isDefault ? t("members.permissionDefault") : ""}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
        {members && members.length === 0 ? (
          <p className="py-4 text-[15px] text-ink-soft">{t("members.empty")}</p>
        ) : null}
      </Section>
    </PageEnter>
  );
}
