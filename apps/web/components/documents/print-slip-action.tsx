"use client";

import { Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { describeDocumentError, documentsApi } from "@/lib/documents/client";
import { documentPrintHref } from "@/lib/documents/format";

/**
 * Issues a slip for one movement and opens the print view. Only users with
 * `record_movements` see the action. Issuance is online-only in this slice; a
 * failure stays in the row instead of minting a local number.
 */
export function PrintSlipAction({ movementId }: { movementId: string }) {
  const router = useRouter();
  const { can } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!can("record_movements")) return null;

  async function issue() {
    setBusy(true);
    setError("");
    try {
      const result = await documentsApi.issue(movementId);
      const paper =
        typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches
          ? "80mm"
          : "a4";
      router.push(documentPrintHref(result.document.id, paper));
    } catch (caught) {
      setError(describeDocumentError(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-1.5 flex items-center justify-end gap-2">
      {error ? (
        <span
          role="alert"
          title={error}
          className="max-w-[150px] truncate text-[11px] font-medium text-beet"
        >
          {error}
        </span>
      ) : null}
      <button
        type="button"
        onClick={() => void issue()}
        disabled={busy}
        className="m3-state inline-flex h-8 items-center gap-1 rounded border border-line bg-raised px-2 text-[12px] font-semibold text-ink-soft transition-colors hover:border-ink/30 hover:text-ink disabled:opacity-50"
      >
        <Printer size={13} strokeWidth={1.8} aria-hidden="true" />
        {busy ? "Issuing…" : "Print slip"}
      </button>
    </div>
  );
}
