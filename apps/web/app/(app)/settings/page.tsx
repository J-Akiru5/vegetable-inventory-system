"use client";

import { Button, Input, Label, Select } from "@vis/ui";
import {
  Building2,
  CircleAlert,
  Database,
  Download,
  Languages,
  LogOut,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { type ThemeChoice, useTheme } from "@/components/providers/theme-provider";
import { ErrorPanel, RowsSkeleton } from "@/components/ui/feedback";
import { PageEnter } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/page-header";
import { api, describeError } from "@/lib/client/api";
import {
  milliToInput,
  parseDecimalToMilli,
  relativeTime,
  todayInputValue,
} from "@/lib/client/format";
import type { SettingsResponse } from "@/lib/client/types";
import { useResource } from "@/lib/client/use-resource";
import { useSync } from "@/lib/offline/sync";

const CURRENCIES = ["PHP", "USD", "EUR", "GBP", "INR", "IDR", "MYR", "THB", "VND", "AUD", "CAD"];

export default function SettingsPage() {
  const router = useRouter();
  const sync = useSync();
  const { session, can } = useAuth();
  const { t, locale, setLocale, labels, locales } = useI18n();
  const { theme, setTheme } = useTheme();
  const resource = useResource<SettingsResponse>("/api/settings", () => api.settings());

  const [initialized, setInitialized] = useState(false);
  const [storeName, setStoreName] = useState("");
  const [currency, setCurrency] = useState("PHP");
  const [expiryDays, setExpiryDays] = useState("3");
  const [lowStockInput, setLowStockInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState("");
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");

  useEffect(() => {
    if (!resource.data || initialized) return;
    const settings = resource.data.settings;
    setStoreName(settings.storeName ?? "Vegetable Inventory");
    setCurrency(settings.currency ?? "PHP");
    setExpiryDays(settings.expiryWarningDays ?? "3");
    const lowStock = Number.parseInt(settings.lowStockDefaultMilli ?? "0", 10);
    setLowStockInput(Number.isFinite(lowStock) && lowStock > 0 ? milliToInput(lowStock) : "");
    setInitialized(true);
  }, [resource.data, initialized]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setSaved("");
    if (!storeName.trim()) {
      setError("The store needs a name.");
      return;
    }
    const expiry = Number.parseInt(expiryDays, 10);
    if (!Number.isFinite(expiry) || expiry < 1 || expiry > 90) {
      setError("The expiry warning window must be between 1 and 90 days.");
      return;
    }
    const lowStockMilli = lowStockInput.trim() === "" ? 0 : parseDecimalToMilli(lowStockInput);
    if (lowStockMilli === null) {
      setError("The low-stock threshold must be a number, or left empty.");
      return;
    }
    setBusy(true);
    try {
      await api.saveSettings({
        storeName: storeName.trim(),
        currency,
        expiryWarningDays: String(expiry),
        lowStockDefaultMilli: String(lowStockMilli),
      });
      setSaved(t("settings.saved"));
      resource.refresh();
      sync.notifyDataChanged();
      void sync.refreshCatalog();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy(false);
    }
  }

  async function exportJson() {
    setExporting(true);
    setExportMessage("");
    setError("");
    try {
      const [catalog, movements, reports] = await Promise.all([
        api.catalog(),
        api.movements({ limit: 500 }),
        api.reports(90),
      ]);
      const payload = {
        exportedAt: new Date().toISOString(),
        app: "Vegetable Inventory",
        version: "0.2.0",
        catalog,
        movements,
        reports,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `vegetable-inventory-${todayInputValue()}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setExportMessage("Export downloaded as JSON.");
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setExporting(false);
    }
  }

  async function clearCache() {
    await sync.clearLocalCache();
    setExportMessage(t("settings.cacheCleared"));
  }

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    setPasswordMessage("");
    setPasswordError("");
    if (!currentPassword || newPassword.length < 8) {
      setPasswordError(t("settings.passwordHint"));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(t("settings.passwordMismatch"));
      return;
    }
    setPasswordBusy(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage(t("settings.passwordSaved"));
    } catch (caught) {
      setPasswordError(describeError(caught));
    } finally {
      setPasswordBusy(false);
    }
  }

  async function logout() {
    setLogoutBusy(true);
    setError("");
    try {
      await api.logout();
      router.replace("/login");
      router.refresh();
    } catch (caught) {
      setError(describeError(caught));
      setLogoutBusy(false);
    }
  }

  return (
    <PageEnter>
      <PageHeader
        eyebrow={t("settings.eyebrow")}
        title={t("settings.title")}
        description={t("settings.description")}
      />

      {!sync.online ? (
        <p className="mt-3 border border-carrot/25 bg-carrot/10 px-3 py-2 text-[14px] text-ink-soft">
          {t("settings.offlineBody")}
        </p>
      ) : null}

      {resource.error && !resource.data ? (
        <div className="mt-6">
          <ErrorPanel
            title="Settings did not load"
            message={resource.error}
            onRetry={resource.refresh}
          />
        </div>
      ) : null}

      {!resource.data && !resource.error ? <RowsSkeleton rows={3} className="mt-6" /> : null}

      {resource.data ? (
        <div className="mt-6 max-w-2xl space-y-8">
          <form onSubmit={save}>
            <Section eyebrow={t("settings.identity")} title={t("settings.store")}>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="settings-store" hint={t("common.required")}>
                    {t("settings.storeName")}
                  </Label>
                  <Input
                    id="settings-store"
                    value={storeName}
                    onChange={(event) => setStoreName(event.target.value)}
                    placeholder="e.g. The Stall"
                  />
                </div>
                <div>
                  <Label htmlFor="settings-currency" hint={t("settings.displayOnly")}>
                    {t("settings.currency")}
                  </Label>
                  <Select
                    id="settings-currency"
                    value={currency}
                    onChange={(event) => setCurrency(event.target.value)}
                    className="h-11"
                  >
                    {CURRENCIES.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                    {!CURRENCIES.includes(currency) ? (
                      <option value={currency}>{currency}</option>
                    ) : null}
                  </Select>
                </div>
              </div>
            </Section>

            <Section
              eyebrow={t("settings.stockRules")}
              title={t("settings.warnings")}
              className="mt-8"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="settings-expiry" hint={t("settings.expiryHint")}>
                    {t("settings.expiry")}
                  </Label>
                  <Input
                    id="settings-expiry"
                    inputMode="numeric"
                    value={expiryDays}
                    onChange={(event) => setExpiryDays(event.target.value.replace(/\D/g, ""))}
                    className="num max-w-[140px]"
                  />
                  <p className="mt-1 text-[13px] text-ink-soft">{t("settings.expiryBody")}</p>
                </div>
                <div>
                  <Label htmlFor="settings-lowstock" hint={t("common.optional")}>
                    {t("settings.lowStock")}
                  </Label>
                  <Input
                    id="settings-lowstock"
                    inputMode="decimal"
                    value={lowStockInput}
                    onChange={(event) => setLowStockInput(event.target.value)}
                    placeholder="0"
                    className="num max-w-[140px]"
                  />
                  <p className="mt-1 text-[13px] text-ink-soft">{t("settings.lowStockBody")}</p>
                </div>
              </div>

              {error ? (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 border border-beet/30 bg-beet/5 px-3 py-2.5 text-[14.5px] text-beet"
                >
                  <CircleAlert size={14} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}
              {saved ? (
                <p className="mt-4 border border-leaf/30 bg-leaf/5 px-3 py-2 text-[14.5px] text-leaf">
                  {saved}
                </p>
              ) : null}

              <div className="mt-4 flex items-center gap-2">
                <Button type="submit" disabled={busy || !sync.online || !can("manage_settings")}>
                  {busy ? t("common.saving") : t("settings.save")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setSaved("");
                    setError("");
                    setInitialized(false);
                    resource.refresh();
                  }}
                  disabled={busy}
                >
                  <RefreshCw size={14} />
                  {t("settings.reset")}
                </Button>
              </div>
            </Section>
          </form>

          <Section
            eyebrow={t("more.organization")}
            title={session?.org?.name ?? t("nav.platform")}
            className="mt-8"
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
                  {t("common.role")}
                </p>
                <p className="mt-1 text-[15px] font-medium">
                  {session?.org?.role ? t(`role.${session.org.role}` as never) : "—"}
                </p>
              </div>
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
                  {t("superadmin.plan")}
                </p>
                <p className="mt-1 text-[15px] font-medium">
                  {session?.org?.plan ? t(`superadmin.plan.${session.org.plan}` as never) : "—"}
                </p>
              </div>
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
                  {t("superadmin.organizations")}
                </p>
                <p className="mt-1 text-[15px] font-medium">{session?.memberships.length ?? 0}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {can("manage_members") ? (
                <Link href="/settings/members">
                  <Button variant="secondary" data-assistant-target="settings-members">
                    <Users size={15} />
                    {t("settings.openMembers")}
                  </Button>
                </Link>
              ) : null}
              {can("manage_ai") ? (
                <Link href="/settings/ai">
                  <Button variant="secondary" data-assistant-target="settings-ai">
                    <Sparkles size={15} />
                    {t("settings.openAi")}
                  </Button>
                </Link>
              ) : null}
              {can("manage_settings") ? (
                <Link href="/settings/audit">
                  <Button variant="secondary" data-assistant-target="settings-audit">
                    <ShieldCheck size={15} />
                    {t("settings.openAudit")}
                  </Button>
                </Link>
              ) : null}
              {can("manage_catalog") || can("manage_settings") ? (
                <Link href="/settings/data">
                  <Button variant="secondary" data-assistant-target="settings-data">
                    <Database size={15} />
                    {t("data.title")}
                  </Button>
                </Link>
              ) : null}
              {session?.platformAdmin ? (
                <Link href="/superadmin">
                  <Button variant="ghost">
                    <Building2 size={15} />
                    {t("nav.superadmin")}
                  </Button>
                </Link>
              ) : null}
            </div>
            <p className="mt-3 max-w-[62ch] text-[13.5px] leading-relaxed text-ink-soft">
              {t("settings.membersBody")}
            </p>
          </Section>

          <Section eyebrow={t("settings.appearance")} title={t("settings.theme")} className="mt-8">
            <div className="flex flex-wrap gap-2">
              {(["light", "dark", "system"] as ThemeChoice[]).map((choice) => (
                <Button
                  key={choice}
                  type="button"
                  variant={theme === choice ? "primary" : "secondary"}
                  aria-pressed={theme === choice}
                  onClick={() => setTheme(choice)}
                  className="h-12 lg:h-10"
                >
                  <Palette size={14} />
                  {t(`theme.${choice}` as "theme.light")}
                </Button>
              ))}
            </div>
            <div className="mt-5">
              <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
                <Languages size={12} />
                {t("settings.language")}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {locales.map((entry) => (
                  <Button
                    key={entry}
                    type="button"
                    size="sm"
                    variant={locale === entry ? "primary" : "secondary"}
                    aria-pressed={locale === entry}
                    onClick={() => setLocale(entry)}
                    className="h-12 min-w-24 lg:h-9 lg:min-w-0"
                  >
                    {labels[entry]}
                  </Button>
                ))}
              </div>
            </div>
          </Section>

          <Section eyebrow={t("settings.localData")} title={t("settings.exportCache")}>
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  onClick={() => void exportJson()}
                  disabled={exporting || !sync.online}
                >
                  <Download size={15} />
                  {exporting ? t("settings.preparing") : t("settings.exportJson")}
                </Button>
                <Button variant="secondary" onClick={() => void clearCache()}>
                  <Database size={15} />
                  {t("settings.clearCache")}
                </Button>
              </div>
              {exportMessage ? <p className="text-[14px] text-leaf">{exportMessage}</p> : null}
              <p className="max-w-[62ch] text-[13.5px] leading-relaxed text-ink-soft">
                {t("settings.exportBody")}
              </p>
              <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-ink-soft">
                {t("settings.lastCatalogSync")} {relativeTime(sync.lastCatalogSync)}
              </p>
            </div>
          </Section>

          <Section eyebrow={t("settings.account")} title={t("settings.changePassword")}>
            <form onSubmit={changePassword} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <Label htmlFor="current-password">{t("settings.currentPassword")}</Label>
                  <Input
                    id="current-password"
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="new-password">{t("settings.newPassword")}</Label>
                  <Input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="confirm-password">{t("settings.confirmPassword")}</Label>
                  <Input
                    id="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </div>
              </div>
              {passwordError ? (
                <p role="alert" className="text-[14.5px] text-beet">
                  {passwordError}
                </p>
              ) : null}
              {passwordMessage ? (
                <p role="status" className="text-[14.5px] text-leaf">
                  {passwordMessage}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={passwordBusy || !sync.online}>
                  {passwordBusy ? t("common.saving") : t("settings.changePassword")}
                </Button>
                <p className="text-[13px] text-ink-soft">{t("settings.passwordHint")}</p>
              </div>
            </form>
          </Section>

          <Section eyebrow={t("settings.account")} title={t("settings.session")}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[15px] font-medium">
                  {session?.user.name ?? "Account"} ·{" "}
                  {session?.org?.role ? t(`role.${session.org.role}` as never) : "Platform"}
                </p>
                <p className="mt-0.5 text-[14px] text-ink-soft">
                  {t("login.offlineNote")} {t("settings.sessionNote")}
                  {sync.pending > 0 ? ` (${sync.pending} ${t("settings.sessionWaiting")})` : ""}.
                </p>
              </div>
              <Button
                variant="danger"
                onClick={() => void logout()}
                disabled={logoutBusy || !sync.online}
              >
                <LogOut size={15} />
                {logoutBusy ? t("settings.signingOut") : t("settings.logout")}
              </Button>
            </div>
          </Section>

          <Section eyebrow={t("settings.about")} title={t("settings.localFirst")} className="pb-4">
            <div className="flex items-start gap-3 text-[14.5px] text-ink-soft">
              <Store size={16} className="mt-0.5 shrink-0 text-leaf" />
              <p className="max-w-[62ch] leading-relaxed">{t("settings.versionBody")}</p>
            </div>
          </Section>
        </div>
      ) : null}
    </PageEnter>
  );
}
