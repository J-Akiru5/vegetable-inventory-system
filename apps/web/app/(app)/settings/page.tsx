"use client";

import { Button, Input, Label, Select } from "@vis/ui";
import { CircleAlert, Database, Download, LogOut, RefreshCw, Store } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
      setSaved("Settings saved.");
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
        version: "0.1.0",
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
    setExportMessage("Cached catalog cleared. Queued movements were kept.");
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
        eyebrow="Settings"
        title="The stall's rules"
        description="Stored locally on this machine. Currency and expiry rules show up across the ledger."
      />

      {!sync.online ? (
        <p className="mt-3 border border-carrot/25 bg-carrot/10 px-3 py-2 text-[12px] text-ink-soft">
          Offline — settings can be read from cache but need the local server to save.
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
            <Section eyebrow="Identity" title="Store">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="settings-store" hint="Required">
                    Store name
                  </Label>
                  <Input
                    id="settings-store"
                    value={storeName}
                    onChange={(event) => setStoreName(event.target.value)}
                    placeholder="e.g. The Stall"
                  />
                </div>
                <div>
                  <Label htmlFor="settings-currency" hint="Display only">
                    Currency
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

            <Section eyebrow="Stock rules" title="Warnings" className="mt-8">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="settings-expiry" hint="1–90 days">
                    Expiry warning window
                  </Label>
                  <Input
                    id="settings-expiry"
                    inputMode="numeric"
                    value={expiryDays}
                    onChange={(event) => setExpiryDays(event.target.value.replace(/\D/g, ""))}
                    className="num max-w-[140px]"
                  />
                  <p className="mt-1 text-[11px] text-ink-soft">
                    Lots expiring inside this window appear on the dashboard.
                  </p>
                </div>
                <div>
                  <Label htmlFor="settings-lowstock" hint="Optional">
                    Default low-stock threshold
                  </Label>
                  <Input
                    id="settings-lowstock"
                    inputMode="decimal"
                    value={lowStockInput}
                    onChange={(event) => setLowStockInput(event.target.value)}
                    placeholder="0"
                    className="num max-w-[140px]"
                  />
                  <p className="mt-1 text-[11px] text-ink-soft">
                    Used for products without their own reorder point. Same unit as the product.
                  </p>
                </div>
              </div>

              {error ? (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 border border-beet/30 bg-beet/5 px-3 py-2.5 text-[12.5px] text-beet"
                >
                  <CircleAlert size={14} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}
              {saved ? (
                <p className="mt-4 border border-leaf/30 bg-leaf/5 px-3 py-2 text-[12.5px] text-leaf">
                  {saved}
                </p>
              ) : null}

              <div className="mt-4 flex items-center gap-2">
                <Button type="submit" disabled={busy || !sync.online}>
                  {busy ? "Saving…" : "Save settings"}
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
                  Reset
                </Button>
              </div>
            </Section>
          </form>

          <Section eyebrow="Local data" title="Export and cache">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  onClick={() => void exportJson()}
                  disabled={exporting || !sync.online}
                >
                  <Download size={15} />
                  {exporting ? "Preparing…" : "Export JSON"}
                </Button>
                <Button variant="secondary" onClick={() => void clearCache()}>
                  <Database size={15} />
                  Clear offline cache
                </Button>
              </div>
              {exportMessage ? <p className="text-[12px] text-leaf">{exportMessage}</p> : null}
              <p className="max-w-[62ch] text-[11.5px] leading-relaxed text-ink-soft">
                Export bundles the catalog, the latest 500 movements and a 90-day report. The
                offline cache keeps the catalog, dashboard and suppliers available without a
                connection; queued movements are never deleted by clearing it.
              </p>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-soft">
                Last catalog sync {relativeTime(sync.lastCatalogSync)}
              </p>
            </div>
          </Section>

          <Section eyebrow="Account" title="Session">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[13px] font-medium">Admin · PIN session</p>
                <p className="mt-0.5 text-[12px] text-ink-soft">
                  The session lasts seven days on this device. Queued movements survive logout
                  {sync.pending > 0 ? ` (${sync.pending} waiting)` : ""}.
                </p>
              </div>
              <Button
                variant="danger"
                onClick={() => void logout()}
                disabled={logoutBusy || !sync.online}
              >
                <LogOut size={15} />
                {logoutBusy ? "Signing out…" : "Log out"}
              </Button>
            </div>
          </Section>

          <Section eyebrow="About" title="Local-first ledger" className="pb-4">
            <div className="flex items-start gap-3 text-[12.5px] text-ink-soft">
              <Store size={16} className="mt-0.5 shrink-0 text-leaf" />
              <p className="max-w-[62ch] leading-relaxed">
                Version 0.1.0. Everything runs on this machine: SQLite for the ledger, IndexedDB for
                the offline cache and outbox. No cloud account, no external sync.
              </p>
            </div>
          </Section>
        </div>
      ) : null}
    </PageEnter>
  );
}
