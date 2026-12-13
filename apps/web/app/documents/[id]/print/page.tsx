import { AppError, type DocumentDetail, getDocument } from "@vis/db";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintToolbar } from "@/components/documents/print-toolbar";
import { DocumentPrintView } from "@/components/documents/print-view";
import { documentDetailHref, parsePaperFormat } from "@/lib/documents/format";
import type { PaperFormat } from "@/lib/documents/types";
import { getServerSession } from "@/lib/server-session";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ format?: string; copy?: string }>;
};

export default async function DocumentPrintPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const query = await searchParams;
  const session = await getServerSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(`/documents/${id}/print`)}`);

  if (!session.org) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10">
        <h1 className="font-display text-2xl">Choose an organization</h1>
        <p className="mt-2 text-sm text-ink-soft">
          Document slips belong to one organization. Switch to an organization to print.
        </p>
        <Link href="/" className="mt-4 inline-block text-sm font-semibold underline">
          Back to the ledger
        </Link>
      </main>
    );
  }

  if (!session.permissions.includes("view_movements")) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10">
        <h1 className="font-display text-2xl">You cannot view this document</h1>
        <p className="mt-2 text-sm text-ink-soft">
          Your role does not include movement history. Ask an owner or manager for access.
        </p>
        <Link
          href={documentDetailHref(id)}
          className="mt-4 inline-block text-sm font-semibold underline"
        >
          Back to document
        </Link>
      </main>
    );
  }

  let document: DocumentDetail;
  try {
    document = await getDocument(session.org.id, id);
  } catch (error) {
    if (error instanceof AppError && error.code === "not_found") notFound();
    throw error;
  }

  const format: PaperFormat = parsePaperFormat(
    query.format,
    document.snapshot.template.paperDefault,
  );
  const explicitCopy = Number(query.copy);
  const copyNumber =
    Number.isSafeInteger(explicitCopy) && explicitCopy > 0 ? explicitCopy : document.reprintCount;

  return (
    <div className="min-h-dvh">
      {/* One @page rule per document: the format is chosen before render. */}
      <style>{`@page { size: ${format === "a4" ? "A4" : "80mm 150mm"}; margin: 0; }`}</style>
      <PrintToolbar
        documentId={document.id}
        number={document.number}
        format={format}
        copyNumber={copyNumber}
        canRecord={session.permissions.includes("record_movements")}
      />
      <DocumentPrintView
        snapshot={document.snapshot}
        format={format}
        status={document.status}
        copyNumber={copyNumber}
      />
    </div>
  );
}
