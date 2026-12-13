import type { ReactNode } from "react";
import { formatDate, formatDateTime, formatMoney, formatQty } from "@/lib/client/format";
import { copyLabel, documentStatusLabel } from "@/lib/documents/format";
import { paginateDocumentLines, signatureLabels } from "@/lib/documents/print";
import type {
  DocumentSnapshot,
  DocumentSnapshotLine,
  DocumentStatus,
  PaperFormat,
} from "@/lib/documents/types";
import styles from "./print.module.css";

/**
 * Renders the frozen snapshot only. No live product joins, no app shell, no
 * theme colors. The same component serves screen preview and paper.
 */
export function DocumentPrintView({
  snapshot,
  format,
  status,
  copyNumber,
}: {
  snapshot: DocumentSnapshot;
  format: PaperFormat;
  status: DocumentStatus;
  copyNumber: number;
}) {
  const pages = paginateDocumentLines(snapshot.lines, format);
  const copy = copyLabel(copyNumber);

  if (format === "80mm") {
    return (
      <div className={styles.screen}>
        {pages.map((page) => (
          <section
            key={`receipt-${page.pageNumber}`}
            className={`${styles.sheet} ${styles.receipt}`}
            aria-label={`${snapshot.document.typeLabel} page ${page.pageNumber} of ${page.totalPages}`}
          >
            <div className={styles.receiptBody}>
              <ReceiptHeader snapshot={snapshot} copy={copy} status={status} />
              <div className={styles.rule} />
              {page.lines.map((line) => (
                <ReceiptLine
                  key={`${line.lineNo}-${line.movementId}`}
                  line={line}
                  currency={snapshot.totals.currency}
                />
              ))}
              {page.pageNumber === page.totalPages ? (
                <>
                  <div className={styles.ruleDashed} />
                  <ReceiptTotals snapshot={snapshot} />
                  <ReceiptNotes snapshot={snapshot} />
                  <ReceiptSignatures snapshot={snapshot} />
                  <p className={styles.receiptDisclaimer}>{snapshot.document.disclaimer}</p>
                </>
              ) : null}
              <footer className={styles.receiptFooter}>
                <span>{snapshot.document.number}</span>
                <span>
                  Page {page.pageNumber} of {page.totalPages}
                </span>
              </footer>
            </div>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className={styles.screen}>
      {pages.map((page) => (
        <section
          key={`a4-${page.pageNumber}`}
          className={`${styles.sheet} ${styles.a4}`}
          aria-label={`${snapshot.document.typeLabel} page ${page.pageNumber} of ${page.totalPages}`}
        >
          <A4Header snapshot={snapshot} copy={copy} status={status} />
          {status === "void" ? (
            <p className={styles.voidMark}>VOID — NOT AN ACTIVE RECORD</p>
          ) : null}
          <A4Meta snapshot={snapshot} />
          <A4Notes snapshot={snapshot} />
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Line</th>
                <th scope="col">Item</th>
                <th scope="col">Lot / expiry</th>
                <th scope="col" className={styles.numeric}>
                  Qty
                </th>
                <th scope="col" className={styles.numeric}>
                  Unit cost
                </th>
                <th scope="col" className={styles.numeric}>
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {page.lines.map((line) => (
                <A4Line
                  key={`${line.lineNo}-${line.movementId}`}
                  line={line}
                  currency={snapshot.totals.currency}
                />
              ))}
            </tbody>
          </table>
          {page.pageNumber === page.totalPages ? (
            <>
              <A4Totals snapshot={snapshot} />
              <A4Signatures snapshot={snapshot} />
              <div className={styles.disclaimer}>
                {snapshot.document.disclaimer}
                <span className={styles.disclaimerSub}>
                  This is an internal stock record. It is not an invoice, official receipt or proof
                  of tax.
                </span>
              </div>
            </>
          ) : null}
          <footer className={styles.pageFooter}>
            <span>
              {snapshot.org.displayName} · {snapshot.document.number} ·{" "}
              {documentStatusLabel(status)}
            </span>
            <span>
              Page {page.pageNumber} of {page.totalPages}
            </span>
          </footer>
        </section>
      ))}
    </div>
  );
}

function A4Header({
  snapshot,
  copy,
  status,
}: {
  snapshot: DocumentSnapshot;
  copy: string | null;
  status: DocumentStatus;
}) {
  return (
    <header className={styles.header}>
      <div>
        <p className={styles.orgName}>{snapshot.org.displayName}</p>
        {snapshot.org.address ? <p className={styles.orgAddress}>{snapshot.org.address}</p> : null}
      </div>
      <div className={styles.docBlock}>
        <p className={styles.docTitle}>{snapshot.document.typeLabel}</p>
        <p className={styles.docNumber}>No. {snapshot.document.number}</p>
        <p className={styles.docMeta}>Issued {formatDateTime(snapshot.document.issuedAt)}</p>
        {copy ? <p className={styles.copyNotice}>{copy}</p> : null}
        {status === "void" ? <p className={styles.copyNotice}>Status: VOID</p> : null}
      </div>
    </header>
  );
}

function MetaRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.metaRow}>
      <span className={styles.metaLabel}>{label}</span>
      <span className={styles.metaValue}>{children}</span>
    </div>
  );
}

function A4Meta({ snapshot }: { snapshot: DocumentSnapshot }) {
  return (
    <div className={styles.metaGrid}>
      {snapshot.supplier ? <MetaRow label="Supplier">{snapshot.supplier.name}</MetaRow> : null}
      <MetaRow label="Occurred">{formatDateTime(snapshot.document.occurredAt)}</MetaRow>
      <MetaRow label="Recorded by">{snapshot.document.createdBy}</MetaRow>
      {snapshot.document.reference ? (
        <MetaRow label="Reference">{snapshot.document.reference}</MetaRow>
      ) : null}
    </div>
  );
}

function A4Notes({ snapshot }: { snapshot: DocumentSnapshot }) {
  if (!snapshot.document.reason && !snapshot.document.note) return null;
  return (
    <div className={styles.notes}>
      {snapshot.document.reason ? (
        <p className={styles.noteLine}>
          <span className={styles.noteLabel}>Reason: </span>
          {snapshot.document.reason}
        </p>
      ) : null}
      {snapshot.document.note ? (
        <p className={styles.noteLine}>
          <span className={styles.noteLabel}>Note: </span>
          {snapshot.document.note}
        </p>
      ) : null}
    </div>
  );
}

function lotText(line: DocumentSnapshotLine): string {
  const parts: string[] = [];
  if (line.lotCode) parts.push(`Lot ${line.lotCode}`);
  if (line.expiresAt) parts.push(`Exp ${formatDate(line.expiresAt)}`);
  return parts.join(" · ");
}

function A4Line({ line, currency }: { line: DocumentSnapshotLine; currency: string }) {
  const lot = lotText(line);
  return (
    <tr>
      <td className={styles.numeric}>{line.lineNo}</td>
      <td>
        {line.description}
        {line.sku ? <span className={styles.subLine}>{line.sku}</span> : null}
      </td>
      <td>{lot || "—"}</td>
      <td className={styles.numeric}>{formatQty(Math.abs(line.quantityMilli), line.unit)}</td>
      <td className={styles.numeric}>
        {line.unitCostCentavos === null ? "—" : formatMoney(line.unitCostCentavos, currency)}
      </td>
      <td className={styles.numeric}>{formatMoney(line.lineTotalCentavos, currency)}</td>
    </tr>
  );
}

function A4Totals({ snapshot }: { snapshot: DocumentSnapshot }) {
  const totalQty = snapshot.lines.reduce((sum, line) => sum + Math.abs(line.quantityMilli), 0);
  return (
    <div className={styles.totals}>
      <div className={styles.totalsBox}>
        <div className={styles.totalRow}>
          <span>Total quantity</span>
          <span>{formatQty(totalQty, snapshot.lines[0]?.unit ?? "piece")}</span>
        </div>
        <div className={`${styles.totalRow} ${styles.totalRowGrand}`}>
          <span>TOTAL</span>
          <span>{formatMoney(snapshot.totals.totalCentavos, snapshot.totals.currency)}</span>
        </div>
      </div>
    </div>
  );
}

function A4Signatures({ snapshot }: { snapshot: DocumentSnapshot }) {
  const [left, right] = signatureLabels(snapshot.document.type);
  return (
    <div className={styles.signatures}>
      <div className={styles.signature}>
        <span className={styles.signatureRole}>{left}</span>
      </div>
      <div className={styles.signature}>
        <span className={styles.signatureRole}>{right}</span>
      </div>
    </div>
  );
}

function ReceiptHeader({
  snapshot,
  copy,
  status,
}: {
  snapshot: DocumentSnapshot;
  copy: string | null;
  status: DocumentStatus;
}) {
  return (
    <header className={styles.receiptHeader}>
      <p className={styles.receiptOrg}>{snapshot.org.displayName}</p>
      {snapshot.org.address ? (
        <p className={styles.receiptAddress}>{snapshot.org.address}</p>
      ) : null}
      <p className={styles.receiptTitle}>{snapshot.document.typeLabel.toUpperCase()}</p>
      <p className={styles.receiptNumber}>No. {snapshot.document.number}</p>
      <p className={styles.receiptMetaLine}>Date: {formatDateTime(snapshot.document.issuedAt)}</p>
      <p className={styles.receiptMetaLine}>By: {snapshot.document.createdBy}</p>
      {snapshot.supplier ? (
        <p className={styles.receiptMetaLine}>Supplier: {snapshot.supplier.name}</p>
      ) : null}
      {copy ? <p className={styles.copyNoticeReceipt}>{copy}</p> : null}
      {status === "void" ? <p className={styles.voidMarkReceipt}>*** VOID ***</p> : null}
    </header>
  );
}

function ReceiptLine({ line, currency }: { line: DocumentSnapshotLine; currency: string }) {
  const lot = lotText(line);
  const total = formatMoney(line.lineTotalCentavos, currency);
  return (
    <div className={styles.item}>
      <p className={styles.itemDescription}>{line.description}</p>
      {line.sku ? <p className={styles.itemSub}>{line.sku}</p> : null}
      {lot ? <p className={styles.itemSub}>{lot}</p> : null}
      <div className={styles.itemRow}>
        <span>
          {formatQty(Math.abs(line.quantityMilli), line.unit)}
          {line.unitCostCentavos !== null
            ? ` @ ${formatMoney(line.unitCostCentavos, currency)}`
            : ""}
        </span>
        <span>{total}</span>
      </div>
    </div>
  );
}

function ReceiptTotals({ snapshot }: { snapshot: DocumentSnapshot }) {
  const totalQty = snapshot.lines.reduce((sum, line) => sum + Math.abs(line.quantityMilli), 0);
  return (
    <>
      <div className={styles.receiptTotalQty}>
        <span>TOTAL QTY</span>
        <span>{formatQty(totalQty, snapshot.lines[0]?.unit ?? "piece")}</span>
      </div>
      <div className={styles.receiptTotal}>
        <span>TOTAL</span>
        <span>{formatMoney(snapshot.totals.totalCentavos, snapshot.totals.currency)}</span>
      </div>
    </>
  );
}

function ReceiptNotes({ snapshot }: { snapshot: DocumentSnapshot }) {
  if (!snapshot.document.reason && !snapshot.document.note && !snapshot.document.reference) {
    return null;
  }
  return (
    <div className={styles.receiptNotes}>
      {snapshot.document.reason ? <p>Reason: {snapshot.document.reason}</p> : null}
      {snapshot.document.note ? <p>Note: {snapshot.document.note}</p> : null}
      {snapshot.document.reference ? <p>Ref: {snapshot.document.reference}</p> : null}
    </div>
  );
}

function ReceiptSignatures({ snapshot }: { snapshot: DocumentSnapshot }) {
  const [left, right] = signatureLabels(snapshot.document.type);
  return (
    <div className={styles.receiptSignatures}>
      <div>{left}</div>
      <div>{right}</div>
    </div>
  );
}
