"use client";

import { Badge, Button, EmptyState, Input, Label } from "@vis/ui";
import { CircleAlert, Plus, Truck, X } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { useI18n } from "@/components/providers/language-provider";
import { EmptyPanel, ErrorPanel, RowsSkeleton } from "@/components/ui/feedback";
import { PageEnter, StaggerList } from "@/components/ui/motion";
import { PageHeader, Section } from "@/components/ui/page-header";
import { ApiError, api, describeError } from "@/lib/client/api";
import { formatDate } from "@/lib/client/format";
import type { Supplier, SuppliersResponse } from "@/lib/client/types";
import { useResource } from "@/lib/client/use-resource";
import { useSync } from "@/lib/offline/sync";

export default function SuppliersPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const sync = useSync();
  const resource = useResource<SuppliersResponse>("/api/suppliers", () => api.suppliers());

  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  const suppliers: Supplier[] = resource.data?.suppliers ?? sync.catalog?.suppliers ?? [];
  const fromCatalog = !resource.data && suppliers.length > 0;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setSaved("");
    if (!name.trim()) {
      setError("Give the supplier a name.");
      return;
    }
    setBusy(true);
    try {
      const response = await api.createSupplier({
        name: name.trim(),
        ...(contactName.trim() ? { contactName: contactName.trim() } : {}),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      setSaved(`${response.supplier.name} added.`);
      setName("");
      setContactName("");
      setPhone("");
      setNotes("");
      resource.refresh();
      sync.notifyDataChanged();
      void sync.refreshCatalog();
    } catch (caught) {
      if (caught instanceof ApiError && caught.isUnauthorized) {
        setError("Your session expired. Log in again, then retry.");
      } else {
        setError(describeError(caught));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageEnter>
      <PageHeader
        eyebrow={t("suppliers.eyebrow")}
        title={t("suppliers.title")}
        description={t("suppliers.description")}
        actions={
          can("manage_suppliers") ? (
            <Button
              variant={formOpen ? "secondary" : "primary"}
              onClick={() => {
                setFormOpen((open) => !open);
                setError("");
                setSaved("");
              }}
              disabled={!sync.online && !formOpen}
            >
              {formOpen ? <X size={15} /> : <Plus size={15} strokeWidth={2} />}
              {formOpen ? t("common.close") : t("suppliers.add")}
            </Button>
          ) : null
        }
      />

      {!sync.online ? (
        <p className="mt-3 border border-carrot/25 bg-carrot/10 px-3 py-2 text-[14px] text-ink-soft">
          Offline — the cached supplier list is shown. Adding a supplier needs the local server.
        </p>
      ) : null}

      {formOpen && can("manage_suppliers") ? (
        <form onSubmit={submit} className="mt-5 border border-line bg-raised px-4 py-4">
          <h2 className="font-display text-lg tracking-[-0.01em]">{t("suppliers.new")}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="supplier-name" hint={t("common.required")}>
                {t("suppliers.name")}
              </Label>
              <Input
                id="supplier-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Baguio Greens Cooperative"
                autoFocus
              />
            </div>
            <div>
              <Label htmlFor="supplier-contact" hint={t("common.optional")}>
                {t("suppliers.contactPerson")}
              </Label>
              <Input
                id="supplier-contact"
                value={contactName}
                onChange={(event) => setContactName(event.target.value)}
                placeholder="e.g. Marites Domingo"
              />
            </div>
            <div>
              <Label htmlFor="supplier-phone" hint={t("common.optional")}>
                {t("suppliers.phone")}
              </Label>
              <Input
                id="supplier-phone"
                inputMode="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="0917 000 0000"
                className="num"
              />
            </div>
            <div>
              <Label htmlFor="supplier-notes" hint={t("common.optional")}>
                {t("suppliers.notes")}
              </Label>
              <Input
                id="supplier-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Delivery days, terms…"
              />
            </div>
          </div>

          {error ? (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 border border-beet/30 bg-beet/5 px-3 py-2.5 text-[14.5px] text-beet"
            >
              <CircleAlert size={14} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}
          {saved ? (
            <p className="mt-3 border border-leaf/30 bg-leaf/5 px-3 py-2 text-[14.5px] text-leaf">
              {saved}
            </p>
          ) : null}

          <div className="mt-4 flex items-center gap-2">
            <Button type="submit" disabled={busy || !sync.online}>
              {busy ? "Saving…" : "Save supplier"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setFormOpen(false);
                setError("");
              }}
              disabled={busy}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      ) : null}

      {resource.error && suppliers.length === 0 ? (
        <div className="mt-5">
          <ErrorPanel
            title={t("suppliers.didNotLoad")}
            message={resource.error}
            onRetry={resource.refresh}
          />
        </div>
      ) : null}

      {resource.loading && suppliers.length === 0 ? (
        <RowsSkeleton rows={5} className="mt-5" />
      ) : null}

      {!resource.loading && !resource.error && suppliers.length === 0 && !formOpen ? (
        <div className="mt-5">
          <EmptyState
            icon={Truck}
            title={t("suppliers.empty")}
            description={t("suppliers.emptyBody")}
            action={
              can("manage_suppliers") ? (
                <Button onClick={() => setFormOpen(true)} disabled={!sync.online}>
                  <Plus size={15} />
                  {t("suppliers.add")}
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : null}

      {suppliers.length > 0 ? (
        <Section
          eyebrow={fromCatalog ? t("common.cached") : undefined}
          title={t("suppliers.all")}
          className="mt-6"
          action={
            <span className="font-mono text-[12px] uppercase tracking-[0.12em] text-ink-soft">
              {suppliers.length}
            </span>
          }
        >
          <div className="border-t border-line">
            <StaggerList key={`suppliers-${suppliers.length}`}>
              {suppliers.map((supplier) => (
                <div key={supplier.id} className="border-b border-line/70 py-3 last:border-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[16px] font-semibold">{supplier.name}</span>
                    <div className="flex items-center gap-2">
                      {typeof supplier.lotCount === "number" ? (
                        <Badge tone="neutral">
                          {supplier.lotCount} {supplier.lotCount === 1 ? "lot" : "lots"}
                        </Badge>
                      ) : null}
                      <span className="font-mono text-[12px] uppercase tracking-[0.1em] text-ink-soft">
                        {t("common.since")} {formatDate(supplier.createdAt)}
                      </span>
                    </div>
                  </div>
                  <div className="mt-0.5 text-[14.5px] text-ink-soft">
                    {supplier.contactName ?? t("suppliers.noContact")}
                    {supplier.phone ? <span className="num"> · {supplier.phone}</span> : null}
                  </div>
                  {supplier.notes ? (
                    <p className="mt-1 max-w-[62ch] text-[14px] text-ink-soft">{supplier.notes}</p>
                  ) : null}
                </div>
              ))}
            </StaggerList>
          </div>
          {fromCatalog ? (
            <p className="mt-3 text-[13.5px] text-ink-soft">
              Offline supplier list. Lots counts refresh on sync.
            </p>
          ) : null}
        </Section>
      ) : null}

      {suppliers.length > 0 && resource.error ? (
        <div className="mt-5">
          <EmptyPanel
            title={t("suppliers.didNotLoad")}
            description={resource.error}
            action={
              <Button variant="secondary" size="sm" onClick={resource.refresh}>
                Try again
              </Button>
            }
          />
        </div>
      ) : null}
    </PageEnter>
  );
}
