# Documents and receipts — research brief

- **Status:** research draft for owner decisions. **Not legal or tax advice.**
- **Date:** 13 December 2026
- **Scope:** document types, Philippine invoicing compliance, receipt content and printing, offline numbering, import/export, and a staged architecture for this codebase.
- **Method:** desk research against BIR primary issuances, browser/vendor documentation, and the repository's schema, API contract, offline queue and deployment model. No BIR office, accountant, printer or user was consulted. No code was changed.

| Label          | Meaning                                                                         |
| -------------- | ------------------------------------------------------------------------------- |
| **Verified**   | Checked against a named primary source (BIR issuance, vendor manual, MDN, RFC). |
| **Inferred**   | A judgement drawn from the evidence; reasonable, but not proven for this stall. |
| **Hypothesis** | A belief to test with the owner, an accountant, the RDO or real hardware.       |
| **Open**       | Cannot be resolved with the sources available here; needs an owner decision.    |

**Contents:** [1 What a document is](#1-what-a-document-is-here) · [2 Philippine compliance](#2-philippine-legal-and-compliance-context) · [3 Content and UX](#3-receipt-content-and-ux) · [4 Offline](#4-offline-behaviour) · [5 Import/export](#5-importexport-industry-grade) · [6 Architecture](#6-recommended-architecture-for-this-codebase) · [7 Acceptance and tests](#7-acceptance-criteria-and-test-plan) · [8 Risks and sources](#8-risks-open-questions-and-sources) · [9 Owner decisions](#9-owner-decisions-and-recommended-defaults)

---

## TL;DR

- **The current ledger can support four operational documents immediately:** goods received note (GRN), issue slip, waste/spoilage slip and stock adjustment slip. A **reorder sheet** fits as a non-binding suggestion. A **sales receipt, customer statement of account, delivery receipt, purchase order or BIR invoice does not fit yet** — each needs either a sales/customer model or BIR registration and a permit.
- **A printed document is not the ledger.** The ledger (`movements`) stays the truth; a document is an immutable snapshot of one or more movements, with its own number, lines, totals and audit trail. The document layer must link to movements from the document side; do not add `movement.document_id`, because `movements` is append-only and its trigger rejects updates.
- **The legal caveat is the main risk.** Since the Ease of Paying Taxes Act, the **Invoice** is the primary BIR document and the Official Receipt is only a supplementary proof of payment. A small stall may lawfully issue an acknowledgement receipt as a supplementary document, but that receipt **cannot replace an invoice when one is required**, and a BIR-registered seller must print `THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.` on supplementary documents. Do not print the word **Invoice**, **Official Receipt**, **VAT** or `Non-VAT Reg TIN` until the organisation's BIR profile is verified and the correct authority (ATP, PTU or AC) exists.
- **Do not build a POS to print a stock slip.** The safest MVP is an internal document layer with its own series, `A4` and `80mm` HTML print views, reprint/void, an offline number-block allocator, CSV import with dry-run, and CSV/XLSX export. A BIR-compliant invoice is a separate, gated phase.
- **Numbering:** one continuous series per organisation and document type; never reset; never reuse a number; issued documents are immutable. Offline devices receive **disjoint number blocks** (for example 200 numbers) from the server. A device that runs out offline blocks new official numbers instead of guessing; printed numbers are never silently renumbered.
- **Printing:** browser `window.print()` with a dedicated print route is the reliable MVP for A4, A5, 58 mm and 80 mm. Browser "Save as PDF" covers PDF offline. Server PDF is a phase-2 convenience (React-PDF, MIT), not a reason to ship Chromium: Vercel's function bundle limit is 250 MB and its docs cite a ~280 MB Chrome download for Puppeteer. Playwright/Puppeteer PDF on Vercel is not justified for a receipt.
- **Android Bluetooth is the awkward part.** Web Bluetooth is BLE-only, supported in Chrome/Edge/Opera/Samsung (including Android) but **not in iOS Safari or Firefox**. Many cheap thermal printers are Bluetooth Classic SPP, which browsers cannot reach. The pragmatic path is a print-service app such as RawBT/Raw Print via a `rawbt:` intent on Android, or a normal OS printer driver at the desktop counter. iOS should use AirPrint or share a PDF, not promise Bluetooth.
- **Import/export should mean "get the stall's records in and out safely", not a document management system.** Direct-to-Supabase-Storage upload, schema-versioned CSV/XLSX, full dry-run against a simulated ledger, row-level errors, transactional apply, idempotency, streaming exports, SHA-256 checksums and PII exclusion are the industry-grade bar. OCR, e-signature, approval workflows and a generic file cabinet are out of scope.
- **Recommended default:** internal operational documents now; sales/BIR invoices only after the owner confirms registration and hardware. The eight owner decisions are at the end, each with a default.

---

## 1. What a document is here

### 1.1 Two families, one rule

| Family                   | Purpose                                                                                                                                             | Legal weight                                                    | This product                                            |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------- |
| **Operational document** | Proves an internal stock event: goods arrived, stock left, stock spoiled, stock was corrected.                                                      | None by itself. It is a business record, not a BIR invoice.     | Fits the current ledger. MVP.                           |
| **Tax document**         | Proves a sale/payment for BIR purposes: Invoice, Official Receipt (supplementary), Acknowledgement Receipt (supplementary), Credit/Refund document. | Regulated: registration, authority, serials, fields, retention. | Needs a sales model and BIR registration. Later, gated. |

The rule: **the ledger is the truth; the document is a frozen snapshot of a moment in the ledger.** A document never becomes a second stock number. If a document is wrong, it is voided and a new one is issued; the movements are corrected by compensating movements, as the existing invariant requires.

### 1.2 Which document types fit today

| Document                                             | What it proves                                                                 | Current ledger support                                            | What is missing                                                                   | Verdict                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| **Goods received note (GRN) / receiving slip**       | Supplier delivered specific lots, quantities and unit costs.                   | `receive` movements, `lots`, `suppliers`, `unit_cost_centavos`.   | A document header, supplier signature block, one document covering several lines. | **MVP.** Best first document.                                   |
| **Issue slip**                                       | Stock left the stall or moved to another stall/consignment.                    | `issue` movements, FEFO lot selection, reason/note/reference.     | A destination field; no sale price exists on an issue movement.                   | **MVP** as an internal stock-out slip, **not** a sales receipt. |
| **Waste / spoilage slip**                            | Stock was lost, with a reason and lot.                                         | `waste` movements, required reason, lot, estimated cost from lot. | Photo attachment, witness signature, reason taxonomy.                             | **MVP.** High value: makes loss visible.                        |
| **Stock adjustment slip**                            | A count correction or data correction.                                         | `adjust` movement with direction and required reason.             | Before/after stock snapshot; approver.                                            | **MVP.** Pair with an audit event.                              |
| **Reorder sheet**                                    | Suggested purchases based on low stock.                                        | `v_reorder_point_milli`, stock projection, supplier.              | A non-binding document; no commitment or expected date.                           | **MVP / phase 2** as a printable sheet, not a purchase order.   |
| **Purchase order (PO)**                              | A commitment to buy at a price, with delivery terms.                           | Supplier and product data exist.                                  | PO status, expected date, price agreement, partial receiving, cancellation.       | **Later.** Needs its own table and workflow.                    |
| **Delivery receipt (DR) to a customer**              | Customer received goods.                                                       | Issue movement can record stock out.                              | Customer, order, price, delivery address, proof of delivery.                      | **Later.** Needs sales/customer.                                |
| **Statement of account (SOA)**                       | Running balance owed or due.                                                   | Supplier SOA can be derived from receive movements and costs.     | Customer SOA needs sales and payments.                                            | **Supplier SOA later; customer SOA after sales.**               |
| **Sales receipt / cash receipt**                     | Customer paid for goods.                                                       | No sale price, payment method, customer or tax on the ledger.     | A sales module: price, discount, payment, tender/change, customer optional, tax.  | **Later.** Do not fake it with an issue slip.                   |
| **BIR Invoice (and supplementary Official Receipt)** | Tax evidence of sale/payment; the invoice is primary, the OR is supplementary. | Nothing.                                                          | BIR registration, ATP or PTU/AC, approved serials, required fields, retention.    | **Gated phase 3.** Not a template exercise.                     |

**Inferred:** when the owner says "receipt printing", they most likely mean a slip for a stock event (a crate in, a kilo out, a spoiled pile), not a POS sale. The current product records no sale, so a sales receipt would be a new module wearing a print template. Confirm this before building.

### 1.3 The link between documents and movements

A GRN can cover several `receive` movements (one per product/lot). A waste slip is usually one movement. A document therefore needs lines that point at movements:

```text
documents 1 ── n document_lines ── 0..1 movements
```

- `document_lines.movement_id` is nullable: a draft or a manual line may not have a movement yet.
- `documents.source_type` / `source_id` record the primary source (`movement`, `import`, `manual`, later `sale`).
- **Do not add `document_id` to `movements`.** The schema has `trg_movements_append_only` (`before update or delete` raises `movements are append-only`). Adding the column would require an update after insert. Link from the document side instead.
- Issue the movement(s) and the document in **one database transaction**. A printed GRN with no movements is worse than no GRN.

---

## 2. Philippine legal and compliance context

> **This section is research, not legal or tax advice.** BIR rules change; the owner's RDO and a Philippine CPA/tax practitioner must confirm the stall's registration, tax type and invoicing obligations. The dates below are the ones in the cited issuances, read in December 2026.

### 2.1 The 2024–2026 regime in one page

| Date / issuance                                | What changed                                                                                                                             | Why it matters here                                                                                                                                                                                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **RA 11976 (EOPT Act)**, effective 22 Jan 2024 | Rewrote registration, invoicing and retention rules.                                                                                     | The **Invoice** is now the primary document for goods and services; the Official Receipt is supplementary.                                                                                                                     |
| **RR 7-2024**, effective 27 Apr 2024           | Implemented the invoicing and registration changes; prescribed invoice contents and the 5-year retention rule.                           | The field list, the `₱500` threshold, the `EXEMPT` marking, and the supplementary-document legend all come from here.                                                                                                          |
| **RR 11-2024**, June 2024                      | Extended/changed the transition for unused Official Receipts and system-generated documents.                                             | Old OR booklets can be used as supplementary documents (stamped) or converted to invoices until consumed; system-generated invoices were renamed and their series continued.                                                   |
| **RR 6-2026**, effective 16 Oct 2026           | Added **creditable withholding tax (CWT)** as a separate invoice item; transition deadlines in 2026–2027.                                | Only matters for B2B transactions where the buyer withholds. An ordinary B2C wet-market sale is not subject to CWT. A future invoice layout should still carry a `Less: Withholding Tax` line (blank/N/A when not applicable). |
| **RMC 98-2026**, 22 Sep 2026                   | Electronic invoicing rules; covered taxpayers must issue e-invoices by **31 Dec 2026**; **micro taxpayers are exempt** from the mandate. | A stall with gross sales below `₱3,000,000` is a micro taxpayer (RR 8-2024) and is not forced into e-invoicing. It may still use a registered manual invoice, CAS, CRM or POS.                                                 |

**Verified:** the invoice replaced the official receipt as the primary evidence of sale; an OR/Payment Receipt/Acknowledgement Receipt issued on collection is a supplementary document ([RR 7-2024](https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.7-%202024.pdf); [RMC 77-2024](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2077-2024.pdf)). **Verified:** micro means gross sales below `₱3,000,000` ([RR 8-2024](https://bir-cdn.bir.gov.ph/BIR/pdf/RR%208-2024.pdf)); micro taxpayers are exempt from the mandatory e-invoice requirement ([RR 11-2025](https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.%2011-2025.pdf); [RMC 98-2026](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2098-2026%20redacted.pdf)).

### 2.2 Who must issue an invoice

| Seller                           | When an invoice is required                                                                                                                                                                                                                                                                          | Source                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **VAT-registered**               | For **every** sale, barter, exchange or lease of goods/services, regardless of amount.                                                                                                                                                                                                               | RR 7-2024 Sec. 3(A)(1); RMC 77-2024 Q1/Q3.                              |
| **Non-VAT registered**           | When the single sale is `₱500` or more; when the buyer requests one regardless of amount; or when the aggregate of sub-`₱500` sales in a day exceeds `₱500` (one aggregate invoice at day end).                                                                                                      | RR 7-2024 Sec. 6(A); RMC 77-2024 Q2/Q3.                                 |
| **Marginal income earner (MIE)** | Gross sales/receipts not exceeding `₱100,000` in any 12-month period, for subsistence/livelihood. Still registers (BIR Form 1901), still registers books and **still issues registered principal receipts/invoices** per RMC 7-2014; exempt from VAT/percentage tax and the annual registration fee. | [RMC 7-2014](https://bir-cdn.bir.gov.ph/BIR/pdf/82435RMC%207-2014.pdf). |
| **Micro taxpayer (< `₱3M`)**     | Not exempt from invoicing; exempt from the **mandatory e-invoice** requirement. May issue a registered manual invoice, or use a CAS/CRM/POS.                                                                                                                                                         | RR 8-2024; RR 11-2025 Sec. 4; RMC 98-2026.                              |
| **Unregistered seller**          | No legal BIR invoice can be issued. Registration obligations depend on the business and gross sales; the RDO is the authority.                                                                                                                                                                       | RR 7-2024 Sec. 5; Tax Code Sec. 236/258.                                |

**Verified:** the `₱500` amount is adjustable every three years using the CPI (RR 7-2024 Sec. 6(A)(1)); the next adjustment could change the threshold. Treat `₱500` as the current figure, not a permanent constant. RR 7-2024 says "`₱500` or more"; RMC 77-2024's enumeration says "more than `₱500`" for a single sale. Treat `₱500` as the operating threshold and confirm the exact edge with the RDO.

### 2.3 What a small stall can legally issue

| Scenario                             | What the stall can hand the customer                                                                                                                                                                                                                                                         | What it must not do                                                                                        |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Not BIR-registered**               | An internal sales acknowledgement / stock slip, clearly marked **not an official receipt or invoice**, for the stall's own records. It has no BIR validity.                                                                                                                                  | Print `Invoice`, `Official Receipt`, `VAT`, a fake TIN, or an ATP/PTU number. Do not imply tax compliance. |
| **BIR-registered, non-VAT, manual**  | A **Non-VAT Invoice** printed by a BIR-accredited printer under an **ATP**, with the approved serial range and required fields. A separate **Acknowledgement Receipt** may be issued on collection as a supplementary document, stamped `THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.` | Use an ordinary receipt as the primary invoice; issue a VAT invoice; reset or reuse serials.               |
| **BIR-registered, non-VAT, POS/CAS** | A system-generated **Non-VAT Invoice** from a registered POS/CAS, with the POS MIN/PTU footer or the CAS PTU/ACCN footer, six-digit-plus serial, and `REPRINT` on copies.                                                                                                                    | Operate the system before the PTU/AC is issued; skip the `EXEMPT` or `SSPT` breakdown.                     |
| **VAT-registered**                   | A **VAT Invoice** for every sale, with VAT shown separately, and the VATable/exempt/zero-rated breakdown where mixed.                                                                                                                                                                        | Issue a non-VAT invoice for a VAT sale; omit VAT.                                                          |
| **Micro, using a registered POS**    | The same as the POS/CAS row, but not required to issue **electronic** invoices.                                                                                                                                                                                                              | Assume "micro" means "no invoicing at all".                                                                |

**The practical distinction the app must encode:**

1. **`Operational document`** — always allowed, clearly marked internal. This is the MVP.
2. **`Supplementary document`** — an acknowledgement receipt, delivery receipt, collection receipt, etc. If the seller is BIR-registered, it must carry the bold legend. It can support a payment but **cannot substitute for an invoice**.
3. **`Invoice`** — only when the organisation profile says it is BIR-registered, the correct authority exists, and the user has a future `issue_invoice` permission (or an owner/admin role check). The app must refuse to print "Invoice" otherwise.

**Inferred:** the safest default for this product is to print **operational documents only** until the owner produces a BIR Certificate of Registration (Form 2303), the tax type (VAT/non-VAT/exempt), and either an ATP (manual) or PTU/AC (system). That is a configuration gate, not a code branch that a staff member can flip.

### 2.4 Required fields on a BIR invoice

RR 7-2024 Sec. 6(B) lists the contents; RR 6-2026 adds item 22 (CWT). The table is the checklist a future invoice template must satisfy. "B2C" means the buyer is an end consumer.

| #   | Field                                                                           | When required                                                           | Notes for this product                                                                                         |
| --- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 1   | Seller's registered name as shown on the BIR COR                                | Always                                                                  | The `storeName` setting is not enough; add a legal name.                                                       |
| 2   | DTI/SEC business name or trade name                                             | Optional                                                                | The store name may be shown as a trade name.                                                                   |
| 3   | `VAT Reg TIN` or `Non-VAT Reg TIN` + 9-digit TIN + 5-digit branch code          | Always                                                                  | Never print a TIN unless verified.                                                                             |
| 4   | Registered business address where the invoice is used                           | Always                                                                  | A stall address, not a home address unless registered.                                                         |
| 5   | The word **Invoice** (Sales/Cash/Charge/Credit/Service/Billing Invoice)         | Always                                                                  | `Invoice` must be prominent, larger than the descriptor.                                                       |
| 6   | Date of transaction                                                             | Always                                                                  | Use the business date in Asia/Manila; show the time for a receipt.                                             |
| 7   | Space for buyer's registered name, address and TIN                              | Always; details required for a VAT-registered buyer at `₱1,000` or more | For B2C, address/TIN are not required; still leave the space.                                                  |
| 8   | Serial number printed prominently                                               | Always                                                                  | 6+ digits for system-generated; sequential; never reused.                                                      |
| 9   | Quantity                                                                        | Always                                                                  | Integer thousandths in the database; formatted at the edge.                                                    |
| 10  | Unit cost                                                                       | Always                                                                  | Integer centavos in the database.                                                                              |
| 11  | Description of goods or nature of service                                       | Always                                                                  | Snapshot the product name; do not rely on a live join.                                                         |
| 12  | Total amount of sale                                                            | Always                                                                  | VAT-inclusive if VAT-registered.                                                                               |
| 13  | VAT amount as a separate item                                                   | VAT-registered only                                                     | Never show VAT on a non-VAT invoice.                                                                           |
| 14  | VATable / VAT / zero-rated / VAT-exempt breakdown                               | VAT-registered with mixed transactions                                  | Separate invoices are allowed if labelled.                                                                     |
| 15  | Supplementary-document legend                                                   | Supplementary documents                                                 | `THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.` in bold.                                                  |
| 16  | The word `EXEMPT`                                                               | Seller not subject to VAT **or** percentage tax                         | The BIR's own POS example names vegetable/fruit/livestock/poultry sellers. Confirm the stall's exact tax type. |
| 17  | `SSPT` and exempt-sales breakdown                                               | Non-VAT seller subject to percentage tax, selling exempt goods          | A vegetable-only seller may fall here or in #16; this is an RDO question.                                      |
| 18  | SC/PWD/NAAC/Solo Parent/MOV details                                             | When the buyer claims a statutory discount                              | ID number, discount breakdown, signature space.                                                                |
| 19  | ATP number/OCN, date, BIR Permit No. (loose leaf), approved serial range        | Manual invoices                                                         | Footer.                                                                                                        |
| 20  | MIN, machine serial/hard disk/software licence, `REPRINT` on copies, PTU number | CRM/POS-generated invoices                                              | Top/bottom footer.                                                                                             |
| 21  | `REPRINT` on copies, PTU/ACCN, series range, date issued                        | CAS/CBA-generated invoices                                              | Top/bottom footer.                                                                                             |
| 22  | `Less: Withholding Tax` / `Less: CWT` and amount                                | When CWT applies; layout line for new invoices                          | B2C normally N/A; show blank/N/A.                                                                              |

**Verified nuance:** the formal text of RR 7-2024 B.15 attaches the "not valid for claim of input tax" phrase to **supplementary documents**. The BIR's own 2026 sample layouts for a **Non-VAT Invoice** also print the phrase ([RMC 112-2026 Annex B-2](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%20112-2026%20ANNEX-B2.pdf)). The practical recommendation is to print it on a non-VAT invoice as well, but have the RDO confirm the layout before the first print run. This is exactly the kind of item that should be a configuration flag, not a hard-coded assumption.

**Verified:** a non-VAT seller that issues a VAT invoice is liable for VAT (without input tax credit) plus a 50% surcharge (RMC 77-2024 Q7; RR 7-2024 Sec. 3(D)). The app must therefore never infer "VAT" from a price or a template.

### 2.5 Authority to print, permit to use, acknowledgement certificate

| Authority                            | Used for                                                                   | How it is obtained                                                                                                                   | What must appear on the document                                                                                 |
| ------------------------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| **ATP** (Authority to Print)         | Manual bound or loose-leaf invoices and supplementary documents.           | BIR Form 1906, filed with the RDO (or through ORUS where available), before an **accredited printer** prints; approved serial range. | ATP No./OCN and date; BIR Permit No. for loose leaf; approved inclusive serials; printer details per the layout. |
| **PTU** (Permit to Use)              | CRM/POS machines and other sales machines/software that generate invoices. | Supplier/developer accreditation via Enhanced eAccReg; taxpayer-user PTU per machine; MIN.                                           | MIN and machine serial at the top; PTU number at the bottom; `REPRINT` on copies; 6+ digit serial.               |
| **AC** (Acknowledgement Certificate) | CAS/CBA and components.                                                    | Registration of the CAS/CBA; ACCN; post-evaluation.                                                                                  | `REPRINT` on copies; PTU/ACCN; series range; date issued.                                                        |

**Verified:** manual invoices need an ATP before an accredited printer prints them (RR 7-2024 Sec. 7; BIR Form 1906). CRM/POS and CAS invoices need the corresponding registration/authority (RR 7-2024 Sec. 6(B)(20)–(21); RMO 24-2023; RMC 5-2021). **Verified:** the 5-year validity phrase on receipts/invoices was removed (RR 6-2022), so do not print "valid for five years" on the document; the **records** are retained for five years.

**The app's position:** if the app generates a document that says "Invoice", it is a sales machine/software (or a CAS). That triggers supplier accreditation and a PTU/AC, plus e-journal/readings/audit requirements. That is a large compliance project, not a print stylesheet. The MVP should not call its output an invoice. If the owner later wants BIR invoices, the pragmatic first step is **ATP-printed manual invoices** with the app printing a supplementary acknowledgement slip, not making the app a registered POS.

### 2.6 Serial numbering, reprints, voids and refunds

**Serial numbering (verified):**

- Invoices must be serially numbered and unique. For system-generated documents, the serial has a minimum of six digits, with a reset counter if applicable; if the system also generates a transaction number, the invoice number must be a different series (RMO 24-2023; RR 7-2024).
- If a seller uses more than one type/name of invoice, each type has its own series (RMC 77-2024 Q18). The series may start at `0000001`, `5000001`, or include an approved prefix/suffix.
- A voided number is never reused. A gap is explained by the voided/spoiled copy, not by renumbering.
- For BIR invoices, the series must match the approved ATP/PTU/AC range. Do not add a year or a prefix that the approved layout does not contain.

**Reprints (verified):** a reprinted CRM/POS/CAS invoice must show `REPRINT` prominently (RR 7-2024 Sec. 6(B)(20)(iii) and (21)(i)). The reprint must not create a new sale or alter the stored original. For internal documents, use `COPY` or `REPRINT` plus the reprint timestamp and copy number.

**Voids and refunds (verified direction; operational detail inferred):** BIR's POS accreditation materials expect adjustment documents for returns, voids, cancellations and refunds to have their own serial series and to reference the original invoice; the original is preserved (RMO 24-2023; its Annex F functional checklist). Do not delete or edit the original. A void consumes the original number and produces a void record; a refund produces a credit/refund document linked to the original. The BIR does not set the stall's consumer refund policy; the business does. What the BIR cares about is the tax trail.

### 2.7 Record retention

**Verified:** books of accounts and other accounting records — including invoices, receipts, vouchers and returns — must be preserved for **five years**, counted from the day after the return filing deadline (or the actual filing date if late) for the taxable year of the last entry. Manual and loose-leaf records stay in hard copy; computerised records stay in electronic copy. If a protest, assessment or refund claim is pending and the records are material, keep them until the case is resolved (RR 7-2024 Sec. 4; Tax Code Sec. 235 as amended by RA 11976).

**Product implication:** issued documents and their attachments should be **soft-deleted/voided, never hard-deleted**, for at least five years. A "delete" button on an issued document is a bug. Attachments tied to a document inherit the document's retention. A backup/export is not a substitute for retention, but it is the recovery path.

### 2.8 Customer data and the Data Privacy Act

**Verified:** the Data Privacy Act (RA 10173) and its IRR require personal data to be collected for a declared, specified and legitimate purpose, kept adequate and not excessive, retained only as long as necessary (or for legal claims/legitimate business purposes), and disposed of securely (RA 10173 Sec. 11; IRR Sec. 19). The NPC does not prescribe a single retention period; the controller must document one ([NPC](https://privacy.gov.ph/implementing-rules-regulations-data-privacy-act-2012)).

**Product implication:** customer name/phone is **optional and off by default**. If added for credit/delivery, collect only what is needed, show a short privacy notice, restrict access by role/RLS, and set a retention rule (for example, 12 months after the last transaction, unless a legal claim or BIR record requires longer). Do not put customer PII in a QR code or a filename. Attachments may contain PII (a supplier DR with a phone number); treat the bucket as private and log access.

### 2.9 Guardrails the app should enforce

| Do                                                                                                      | Don't                                                                               |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Print `OPERATIONAL DOCUMENT — NOT AN OFFICIAL RECEIPT OR INVOICE` by default.                           | Print `Invoice` or `Official Receipt` without a verified BIR profile and authority. |
| Store a legal name, TIN type, TIN, branch code, address, ATP/PTU/ACCN separately from the display name. | Reuse `storeName` as the legal seller name.                                         |
| Show `EXEMPT` only when the profile says the sale is not subject to VAT or percentage tax.              | Guess the tax type from the product category.                                       |
| Print `THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.` on supplementary documents.                  | Put the legend on a document that claims to be a VAT invoice.                       |
| Keep issued documents immutable; void and reissue.                                                      | Edit a printed document's lines or number.                                          |
| Keep one series per org/doc type; never reset.                                                          | Reuse a voided number or reset numbering each year for BIR invoices.                |
| Log every print, reprint, void, refund and number allocation.                                           | Treat a reprint as a new sale.                                                      |
| Retain for five years; soft-delete only.                                                                | Hard-delete an issued document or its attachment.                                   |

---

## 3. Receipt content and UX

### 3.1 Field tiers

| Tier                        | Fields                                                                                                                                                                                                                                       | Applies to                     |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| **Minimum operational**     | Store name, document title, document number, date/time, issued by, line description, quantity + unit, lot code (where relevant), total quantity, reason/reference, signature line if the document changes custody, internal-document legend. | GRN, issue, waste, adjustment. |
| **Recommended operational** | Supplier/customer name (optional), supplier DR/invoice reference, unit cost and line value (for GRN/waste), before/after stock for an adjustment, photo attachment, witness/checker, page `x of y`, QR to the record.                        | GRN, waste, adjustment.        |
| **BIR invoice only**        | Legal name, `VAT/Non-VAT Reg TIN` + branch, registered address, the word `Invoice`, approved serial, buyer details (B2C exception), VAT/SSPT/exempt breakdown, statutory discount block, ATP/PTU/ACCN footer, CWT line, `REPRINT`.           | Phase 3, gated.                |
| **Sales-only**              | Unit price, discount, subtotal, payment method, amount tendered, change, customer optional, cashier, OR/receipt reference.                                                                                                                   | Phase 3 sales module.          |

### 3.2 Sample 80 mm layouts

The safe content width is **72 mm** on an 80 mm roll (about 42–48 monospace characters) and **48 mm** on a 58 mm roll (about 32 characters). The samples below use 42 characters so they also fit 512-dot 80 mm printers. A 58 mm version should drop the lot line or wrap it. The samples use **Matuod** as the proposed working name from [`brand-brief.md`](brand-brief.md); replace it with the registered store name when the owner decides.

**Issue slip (internal):**

```text
MATUOD MARKET LEDGER
Jaro, Iloilo City
ISSUE SLIP
No. ISS-2026-000456
Date: 2026-12-13 08:42
By: Maria

To: Stall 2 / consignment

2.500 kg  PECHAY
          Lot L-0412
1.000 kg  TOMATOES
          Lot L-0418

Total qty: 3.500 kg
Reason: Transfer to stall 2

________________________
Received by

INTERNAL DOCUMENT
NOT AN OFFICIAL RECEIPT OR INVOICE
```

**Goods received note (internal):**

```text
MATUOD MARKET LEDGER
GOODS RECEIVED NOTE
No. GRN-2026-000123
Date: 2026-12-13 05:55
Supplier: Jaro Vegetable Trading
DR No.: 88421

2.500 kg  PECHAY      @ 45.00  112.50
          Lot L-0412  exp 12-16
1.000 kg  TOMATOES    @ 60.00   60.00
          Lot L-0418  exp 12-18

TOTAL                            172.50

Received by: ____________
Checked by:  ____________

INTERNAL DOCUMENT
NOT AN OFFICIAL RECEIPT OR INVOICE
```

**Waste / spoilage slip (internal):**

```text
MATUOD MARKET LEDGER
WASTE / SPOILAGE SLIP
No. WST-2026-000078
Date: 2026-12-13 18:10
By: Maria

0.750 kg  PECHAY
          Lot L-0412
Reason: Wilting / trim
Est. cost: 33.75

Witness: ____________

INTERNAL DOCUMENT
NOT AN OFFICIAL RECEIPT OR INVOICE
```

**Sales receipt (phase 3, illustrative only):**

> This needs a sales module (price, payment, customer, tax) and, if it is a BIR invoice, a verified registration and authority. It is shown so the content requirements are concrete, not because the current ledger can produce it.

```text
MATUOD MARKET LEDGER
Jaro, Iloilo City
SALES RECEIPT
No. 000123
Date: 2026-12-13 09:15
Cashier: Maria

2.500 kg  PECHAY        @ 60.00  150.00
1.000 kg  TOMATOES      @ 80.00   80.00
--------------------------------------
TOTAL                             230.00
CASH                              250.00
CHANGE                             20.00

Customer: ____________________
Signature: ___________________

THIS DOCUMENT IS NOT VALID FOR
CLAIM OF INPUT TAX.
```

### 3.3 Sample A4 layouts

**A4 goods received note (internal):**

```text
┌──────────────────────────────────────────────────────────────────────┐
│ MATUOD MARKET LEDGER                            GOODS RECEIVED NOTE │
│ Jaro, Iloilo City                                        GRN-000123 │
│                                                                      │
│ Supplier: Jaro Vegetable Trading        Date: 13 Dec 2026 05:55     │
│ Supplier DR: 88421                      Received by: Maria          │
├──────┬────────────────────┬──────────┬──────────┬─────────┬──────────┤
│ Line │ Item               │ Lot      │ Qty      │ Unit    │ Amount   │
├──────┼────────────────────┼──────────┼──────────┼─────────┼──────────┤
│ 1    │ Pechay             │ L-0412   │ 2.500 kg │ 45.00   │ 112.50   │
│ 2    │ Tomatoes           │ L-0418   │ 1.000 kg │ 60.00   │  60.00   │
├──────┴────────────────────┴──────────┴──────────┴─────────┼──────────┤
│ Total quantity: 3.500 kg                                  │ 172.50   │
└───────────────────────────────────────────────────────────┴──────────┘

Received by: ____________________     Checked by: ____________________

INTERNAL DOCUMENT — NOT AN OFFICIAL RECEIPT OR INVOICE
Page 1 of 1
```

**A4 non-VAT invoice — illustrative layout only:**

> This is **not** a compliant template and must not be printed as an invoice until the owner's BIR registration, tax type, ATP/PTU/AC and layout are verified. It shows the field structure a future template must satisfy.

```text
┌──────────────────────────────────────────────────────────────────────┐
│ [LOGO]  REGISTERED NAME AS ON BIR COR                 INVOICE        │
│         Non-VAT Reg TIN 000-000-000-00000                            │
│         Registered business address                                  │
│                                                                      │
│ Invoice No. 000123                     Date: 13 Dec 2026 09:15      │
│ Sold to: ______________________________  TIN: ______________________ │
│ Address: ___________________________________________________________ │
├──────┬────────────────────┬──────────┬──────────┬─────────┬──────────┤
│ Line │ Description        │ Qty      │ Unit cost│ Amount  │          │
├──────┼────────────────────┼──────────┼──────────┼─────────┼──────────┤
│ 1    │ Pechay             │ 2.500 kg │ 45.00    │ 112.50  │          │
│ 2    │ Tomatoes           │ 1.000 kg │ 60.00    │  60.00  │          │
├──────┴────────────────────┴──────────┴──────────┴─────────┼──────────┤
│ Total sales                                               │ 172.50   │
│ Less: Discount                                            │   0.00   │
│ Less: Withholding Tax / CWT                               │   0.00   │
│ TOTAL AMOUNT DUE                                          │ 172.50   │
├───────────────────────────────────────────────────────────┴──────────┤
│ EXEMPT                                                                │
│ THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.                    │
│ ATP No. ____________  Date issued: __________  Series: ____________   │
│ (or PTU/ACCN: ____________  Series range: ____________  Date: ______) │
└──────────────────────────────────────────────────────────────────────┘

Received the amount of ₱172.50 in cash.        Cashier: ____________
```

### 3.4 Numbering strategy

| Rule         | Internal operational document                                 | BIR invoice (phase 3)                                                      |
| ------------ | ------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Series scope | Per `org_id` + `doc_type`                                     | Per `org_id` + invoice type; per establishment/branch if registered        |
| Format       | `GRN-2026-000123` (prefix + year + 6 digits)                  | Approved serial only, 6+ digits, no unapproved prefix/year                 |
| Reset        | Never reset; the year is part of the display, not the counter | Never reset; continues until the approved range is exhausted               |
| Reuse        | Never                                                         | Never                                                                      |
| Gaps         | Allowed for a documented void/spoiled number; log it          | Must be explained by a void/spoiled copy; report as required               |
| Offline      | Blocks of numbers per device                                  | Blocks must lie inside the approved ATP/PTU/AC range                       |
| Void         | Consumes the number; create a void record                     | Consumes the number; retain the voided copy; replacement gets a new number |
| Reprint      | Mark `COPY`/`REPRINT`, timestamp, copy number                 | `REPRINT` prominent; no new sale                                           |
| Immutability | Issued document and snapshot are frozen                       | Same; the serial and fields are frozen                                     |

**Why "per org, per type" and not one global counter:** a GRN and a waste slip answer different questions; separate series make the paper trail legible and let a BIR invoice series stay clean. The BIR also expects separate series when more than one invoice type is used (RMC 77-2024 Q18).

**Immutability:** a draft may be edited; an issued document may not. The issued row stores a `snapshot_json` (seller profile, buyer, lines, totals, legends, template version) and a `content_hash`. The print view renders the snapshot, not live product names. This is what makes a reprint truthful after a product is renamed.

### 3.5 Print layouts

| Paper         | Physical width |              Safe content width | Approx. monospace chars | Typical use                      |
| ------------- | -------------- | ------------------------------: | ----------------------: | -------------------------------- |
| 58 mm thermal | 58 mm          |      48 mm (some heads 52.5 mm) |                      32 | Pocket printer, small slip       |
| 80 mm thermal | 80 mm          | 72 mm (some narrow heads 64 mm) |                   42–48 | Counter receipt, GRN, waste slip |
| A5            | 148 × 210 mm   |       128 mm with 10 mm margins |                       — | Short GRN, statement             |
| A4            | 210 × 297 mm   |       178 mm with 16 mm margins |                       — | GRN, invoice, SOA                |

**Verified:** Epson specifies 72.0 mm/576 dots for 80 mm paper and 52.5 mm/420 dots for 58 mm on the TM-T20III/TM-m30III; some 58 mm printers use 48 mm/384 dots. Design to the **narrower** width (48 mm / 72 mm) and test the actual printer.

**CSS print rules (MVP):**

```css
/* Each print route loads ONE of these stylesheets. Do not combine @page rules:
   in a single document the last matching @page wins. */

/* --- 80 mm route (the only @page rule in this stylesheet) --- */
@page {
  size: 80mm 140mm;
  margin: 0;
} /* explicit height is a compromise; test the printer */
.receipt-80 {
  width: 72mm;
  padding: 2mm 4mm;
  font:
    9pt / 1.25 "IBM Plex Mono",
    ui-monospace,
    monospace;
  color: #000;
  background: #fff;
}
.receipt-80 .row {
  display: flex;
  justify-content: space-between;
  gap: 2mm;
}
.receipt-80 .rule {
  border-top: 0.3mm solid #000;
  margin: 1.5mm 0;
}
.receipt-80 .center {
  text-align: center;
}
.receipt-80 .small {
  font-size: 7.5pt;
}
.receipt-80 .total {
  font-weight: 700;
  font-size: 10pt;
}

/* --- A4/A5 route (the only @page rule in this stylesheet) --- */
@page {
  size: A4;
  margin: 14mm 16mm;
} /* use A5 / 10mm for the A5 variant */
.doc-a4 {
  font:
    10pt / 1.4 Inter,
    system-ui,
    sans-serif;
  color: #000;
}
.doc-a4 table {
  width: 100%;
  border-collapse: collapse;
}
.doc-a4 th,
.doc-a4 td {
  border-bottom: 0.2mm solid #000;
  padding: 2mm 1.5mm;
}
.doc-a4 thead {
  display: table-header-group;
}
.doc-a4 tr {
  break-inside: avoid;
}
.doc-a4 .totals {
  break-inside: avoid;
}

@media print {
  .no-print {
    display: none !important;
  }
  .print-only {
    display: block !important;
  }
  a {
    color: #000;
    text-decoration: none;
  }
}
```

**Practical rules:**

- **One print route per document**, e.g. `/documents/[id]/print?format=80mm`, rendering only the document. Do not print the app shell. `window.print()` blocks while the dialog is open; use a dedicated route or a new tab.
- **Page height on thermal is driver-dependent.** CSS `@page size` takes a length pair; there is no portable "continuous roll" value. Use an explicit height that fits one receipt, keep the content shorter than that, and verify the printer's feed/cut behaviour. If the printer cuts after every page, a too-tall page wastes paper; a too-short page splits the receipt.
- **Monochrome first.** Pure black on white, 0.2–0.4 mm rules, no gray fills (thermal dithering turns them muddy). Use gray only for A4 screen/print, and test on a mono laser.
- **Type sizes:** receipt body 9–10 pt mono; totals 10–11 pt bold; A4 body 10 pt; line items 10–11 pt. Nothing below 8 pt on paper. The stall is outdoors; 9 pt mono is the floor.
- **Safe margins:** 2–4 mm inside the thermal content width; 10–16 mm on A4/A5. Keep 5 mm clear of the cutter and the paper edge. Do not put a QR or barcode within 5 mm of an edge.
- **Cut marks:** thermal auto-cuts; A4/A5 can use corner crop marks only when the paper is pre-cut. Do not add cut marks to a normal office print.
- **Logo:** use a one-colour wordmark or a 1-bit PNG at 384/576 px wide. Fine detail, gradients and thin strokes disappear on thermal. The brand brief's one-colour mark is the right constraint. Text is more reliable than a raster logo on 58 mm.
- **Page breaks:** repeat the table header (`thead { display: table-header-group; }`), keep a line row and the totals block together (`break-inside: avoid`), and never leave the totals alone on a new page.
- **Long receipts:** a GRN with 40 lines will not fit one 80 mm page; let it paginate and print `Page 1 of 2` plus the document number on every page. A receipt should not silently truncate.

### 3.6 Printing paths

| Path                                  | Device                                            | Mechanism                                  | Reliability   | Caveats                                                                                                    |
| ------------------------------------- | ------------------------------------------------- | ------------------------------------------ | ------------- | ---------------------------------------------------------------------------------------------------------- |
| **OS printer driver + browser print** | Desktop/laptop, USB or LAN printer                | `window.print()` → print dialog → driver   | **High**      | The counter's normal path. Works with A4 and thermal if the driver is installed.                           |
| **Browser print to PDF**              | Any                                               | Print dialog → "Save as PDF"               | **High**      | Offline-capable; PDF fidelity depends on the browser. Good MVP "PDF" path.                                 |
| **Web Share API (files)**             | Android Chrome (native share sheet), some desktop | `navigator.share({ files: [pdf] })`        | Medium        | Secure context + user gesture; `navigator.canShare` check; not universal.                                  |
| **RawBT / Raw Print intent**          | Android                                           | `rawbt:base64,<ESC/POS>` or `rawbt:<text>` | Medium–high   | Requires the print-service app; free tiers may add a notice; Android intent size limit (~1 MB).            |
| **Web Bluetooth (BLE)**               | Chrome/Edge/Opera/Samsung, desktop or Android     | GATT write of ESC/POS bytes                | Medium        | **BLE only**, not Bluetooth Classic SPP; **not iOS Safari**, not Firefox. Many cheap printers are Classic. |
| **Bluetooth Classic SPP**             | Android native / wrapper                          | Native Bluetooth socket                    | High (native) | **No browser API.** A PWA cannot do it without a native bridge.                                            |
| **Network printer :9100**             | Server/bridge                                     | Raw TCP to printer                         | High (server) | A browser cannot open a raw TCP socket; needs a local bridge or server. Not a PWA path.                    |
| **AirPrint**                          | iOS                                               | OS print dialog                            | High          | The printer must support AirPrint; otherwise share a PDF.                                                  |

**Verified:** `window.print()` opens the print dialog and blocks while it is open (MDN). **Verified:** Web Bluetooth is BLE-only and unsupported in iOS Safari and Firefox; Chrome Android supports it (MDN; Can I use). **Verified:** `navigator.share()` can share files but is limited-availability and needs transient activation (MDN). **Verified:** RawBT exposes an intent/`rawbt:` scheme for ESC/POS and text (RawBT; Raw Print's integration guide). **Inferred:** for this stall, the reliable combination is a desktop OS driver at the counter, browser print for A4/80 mm, and an Android print-service app for phone Bluetooth; do not promise iPhone Bluetooth printing.

**PWA limits to state plainly:** no background printing, no raw Bluetooth Classic, no raw TCP to a network printer, no silent print without the user's print dialog (except a native/bridge app), and the service worker cannot access a printer. Offline printing works because the document HTML is local and the OS/driver or print-service app handles the device.

**ESC/POS in one paragraph:** ESC/POS is the de facto command set for thermal receipt printers. Text is sent as bytes in a selected code page; accented Hiligaynon/Tagalog characters may not exist in the printer's default page, so either select a supported code page, transliterate, or render the receipt as a 1-bit raster image. RawBT/Raw Print accept raw ESC/POS bytes via a `rawbt:base64,...` intent and own the Bluetooth/USB connection. A browser cannot send raw ESC/POS to a Bluetooth Classic printer; it can only use Web Bluetooth with a BLE printer that exposes a writable GATT characteristic.

### 3.7 QR and barcode options

| Option                              | Use                                                      | Constraint                                                                           |
| ----------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **QR to a verification URL**        | A4 documents; scan to open the record (auth required).   | Needs network; do not encode PII; signed/opaque token, not a sequential ID alone.    |
| **QR with a compact payload**       | Offline check: document number + hash prefix.            | Small capacity; not a legal e-invoice QR; do not claim BIR compliance.               |
| **Code 128 of the document number** | A4/GRN; scan into the app or a spreadsheet.              | Test at 203 dpi; keep ≥ 10 mm quiet zone.                                            |
| **Product barcode (EAN/UPC)**       | Packaged goods only.                                     | Produce usually has no barcode; the product already has an optional `barcode` field. |
| **BIR e-invoice QR**                | Only if the app becomes a registered e-invoicing system. | Separate regulatory requirement; out of scope.                                       |

**Recommendation:** QR on A4 only; Code 128 on A4/GRN if the owner wants scan-to-find. Do not put a QR on 58 mm; it eats the receipt. Do not put a customer name, phone or TIN in a QR payload.

---

## 4. Offline behaviour

### 4.1 The principle

**Issue locally, print immediately, sync later, never duplicate.** A receipt printed at the stall cannot wait for the network. The server remains the canonical record, but the printed number must be unique at the moment of printing, not after a round trip.

This is the same shape as the existing movement outbox: a client UUID/idempotency key survives reloads, the server deduplicates, and a conflict stays visible instead of being silently retried. Documents add one hard problem: **the number is visible on paper**, so it cannot be reassigned later.

### 4.2 Number blocks

The server allocates a **disjoint block of numbers** to each device while online. The device consumes the block sequentially offline. Blocks are the only safe way to get unique printed numbers without a network round trip.

```text
Server series: next_number = 1001
Device A requests 200  → block A: 1001–1200, server next = 1201
Device B requests 200  → block B: 1201–1400, server next = 1401

Device A offline: 1001, 1002, 1003 … (never 1201)
Device B offline: 1201, 1202, 1203 … (never 1001)
```

| Block state | Meaning                                    | What the device may do                                               |
| ----------- | ------------------------------------------ | -------------------------------------------------------------------- |
| `open`      | Allocated, numbers remaining.              | Issue the next number.                                               |
| `exhausted` | `next_number > end_number`.                | Request a new block when online; block issuance offline.             |
| `closed`    | Device retired or returned unused numbers. | No further issuance; gaps are recorded.                              |
| `revoked`   | Device lost/compromised.                   | Existing issued documents remain valid; no further numbers accepted. |

**Rules:**

1. The server allocates with a row lock (`select … for update`) on the series, then increments `next_number` by the block size in the same transaction. Two concurrent requests cannot overlap.
2. A block is bound to a `device_id` and a `series_id`. The sync endpoint rejects a document whose number is outside its block or whose block belongs to another device.
3. The device issues **in order**. If a print fails before the paper is handed over, the device records the number as `spoiled`/`void` and moves on; it does not reuse it.
4. A device warns at 20% remaining and blocks new official numbers at zero. A "provisional" mode (no official number, clearly marked `PROVISIONAL`) is an owner decision, not a default.
5. For BIR invoices, the block must lie inside the approved ATP/PTU/AC range; the allocator refuses to exceed `max_number`. Never allocate a number the BIR did not approve.

### 4.3 Issue-and-sync sequence

```text
1. Staff taps "Issue receipt" for a movement.
2. Client creates a document draft in Dexie:
   - clientId (UUID), orgId, type, lines snapshot, totals
   - blockId, documentNumber = block.next
3. Client increments block.next locally, marks the document "issued".
4. Client renders the local print view and calls window.print().
5. Client enqueues the document in the Dexie outbox with its clientId.
6. When online, POST /api/documents/sync with a batch of up to 50.
7. Server, per item:
   - auth + org membership
   - validate block/device/number
   - validate lines/movements/totals
   - insert document + lines + events in one transaction
   - unique (org_id, series_id, document_number) catches duplicates
   - return synced | duplicate | conflict | error
8. Client removes synced/duplicate rows; conflict rows stay visible.
```

### 4.4 Sync result and conflict handling

| Result      | Meaning                                                                                             | Client action                                                                                         |
| ----------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `synced`    | Server stored the document; canonical number/time returned.                                         | Mark local row synced, update canonical fields, remove from outbox.                                   |
| `duplicate` | Same `clientId`/idempotency key already stored.                                                     | Treat as success; do not print again.                                                                 |
| `conflict`  | Number out of block, number already used, block revoked, movement missing, document already voided. | Keep the local document and printed copy visible; show the conflict reason; require a human decision. |
| `error`     | Validation/transient server error.                                                                  | Retry with the same key; never mint a new key.                                                        |

**Hard rule: never auto-renumber a printed receipt.** If the server rejects number `1007`, the printed paper still says `1007`. The resolution is a void of `1007` (if it was issued in error) and a new document with a fresh number, with both records linked. A silent renumber creates two different documents with the same number, which is worse than a sync error.

### 4.5 Edge cases

| Edge case                                     | Handling                                                                                                                                                           |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Device clock wrong                            | Store device `issued_at` and server `received_at`; flag skew > 5 minutes; do not rewrite the printed date. Use the movement's `occurred_at` for the business date. |
| Block exhausted offline                       | Block official issuance; show "Connect to get more numbers". Provisional mode only if the owner explicitly enables it.                                             |
| Device lost with an open block                | Revoke the block; existing documents stay valid; report the unused range. Do not reuse the numbers.                                                                |
| Same `clientId` retried after a lost response | Server returns `duplicate`; client removes the outbox row.                                                                                                         |
| Document synced but movement later voided     | Keep the document as a historical record; create a compensating movement and a void/refund document; do not delete the original.                                   |
| Two devices somehow use the same number       | Unique constraint rejects the second; mark it `conflict`; void/reissue manually. This should be impossible with blocks, but the constraint is the backstop.        |
| Offline photo attachment                      | Store a compressed blob in Dexie; upload after the document syncs; link by `clientId`. Warn if IndexedDB quota is low.                                             |
| App reload during print                       | The outbox row and block counter are already persisted; on reload, show "Issued, not yet synced" and allow reprint with `COPY`.                                    |

### 4.6 What not to do

- Do not allocate numbers **only** on the server and print after a round trip; the stall loses the sale when the signal drops.
- Do not renumber after sync.
- Do not reuse a voided or spoiled number.
- Do not let a device pick a random number.
- Do not treat a conflict as a generic retry; a printed number conflict needs a human.
- Do not sync a document without its movement(s) in the same transaction.

---

## 5. Import/export, industry-grade

### 5.1 What "documents import/export" should mean here

| In scope                                                                    | Out of scope (for now)                                                |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Products, suppliers, opening stock/lots, and movement history via CSV/XLSX. | OCR of supplier delivery receipts.                                    |
| A dry-run that replays the ledger and reports row-level errors.             | Document classification or auto-extraction.                           |
| Transactional apply with idempotency and rollback.                          | E-signature or approval workflows.                                    |
| Filtered CSV/XLSX exports for the accountant.                               | A searchable file cabinet for arbitrary files.                        |
| PDF exports of issued documents.                                            | Customer portals or public document sharing.                          |
| A JSON backup with a manifest and checksums.                                | A full document management system.                                    |
| Attachments (photos, supplier DRs, proof of payment) tied to a document.    | Version history of arbitrary files, retention holds, legal discovery. |

**The product bar is integrity, auditability and recoverability, not feature breadth.** A stall does not need a DMS; it needs to get its records into the app without corrupting the ledger, and out of the app when the accountant or the BIR asks.

### 5.2 Pipeline

```text
Browser                         API (Vercel function)              Supabase
  │  POST /api/imports                 │                              │
  │  { kind, filename, size, sha256 }  │                              │
  │───────────────────────────────────>│  create import_jobs row      │
  │<── signed upload URL ──────────────│                              │
  │  PUT file directly to Storage ────────────────────────────────────>│ imports/{org}/{job}/source.csv
  │  POST /api/imports/:id/preview     │                              │
  │───────────────────────────────────>│  stream object, parse,       │
  │                                    │  validate, simulate ledger   │
  │<── counts + first 100 errors ──────│  store import_job_errors     │
  │  POST /api/imports/:id/apply       │                              │
  │───────────────────────────────────>│  re-validate, transaction,   │
  │                                    │  insert in dependency order  │
  │<── applied / failed + counts ──────│  audit + result_json         │
```

**Why direct-to-Storage:** Vercel Functions accept a **4.5 MB** request body by default (20 MiB only in a limited beta with 4 GB memory), and responses are limited to 4.5 MB unless streamed ([Vercel limits](https://vercel.com/docs/functions/limitations)). A CSV upload through the function is fragile; a signed upload to Storage avoids the limit and keeps the function's memory flat. This is an **inferred architecture recommendation** from the verified limits.

### 5.3 CSV contract

| Rule              | Decision                                                                                                                                                                                                                                        |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Encoding          | UTF-8, with or without BOM. Strip a leading BOM before parsing the header. Reject invalid UTF-8 with a clear "re-save as UTF-8" error; do not silently guess Windows-1252.                                                                      |
| Line endings      | Accept CRLF and LF; write CRLF per RFC 4180.                                                                                                                                                                                                    |
| Delimiter         | Comma by default; accept semicolon/tab only when the user selects it in the preview. Do not auto-guess silently.                                                                                                                                |
| Quoting           | RFC 4180: quote fields containing comma, quote or newline; double internal quotes.                                                                                                                                                              |
| Header            | Required. Exact, case-insensitive names; unknown columns are a warning, not a silent drop.                                                                                                                                                      |
| Schema version    | Required `schema_version` column (integer). Reject an unknown major version with the supported versions in the message.                                                                                                                         |
| Rows              | Max 20,000 for synchronous preview; above that, a background/chunked job. Max 10 MB file.                                                                                                                                                       |
| Blank rows        | Ignore a fully blank row; a partially blank row is an error.                                                                                                                                                                                    |
| Formula injection | Prefix cells beginning with `= + - @`, tab, CR or LF with a tab inside the quoted field on **export**; on **import**, never evaluate formulas (read as text). See [OWASP CSV Injection](https://owasp.org/www-community/attacks/CSV_Injection). |
| Duplicate rows    | Detect by natural key and by idempotency key; warn, do not silently merge.                                                                                                                                                                      |

**Verified:** RFC 4180 defines the comma-separated format, CRLF records, quoting and the `text/csv` MIME type. **Verified:** Excel opens a UTF-8 CSV correctly only if it has a BOM, or through its text import flow ([Microsoft Support](https://support.microsoft.com/en-us/excel/opening-csv-utf-8-files-correctly-in-excel)). **Verified:** CSV formula injection is a real spreadsheet risk; OWASP documents both the `=`/`+`/`-`/`@` prefixes and the Excel-resistant tab-prefix mitigation.

### 5.4 Templates

**Products:**

```csv
schema_version,sku,barcode,name,category,unit,reorder_point_milli,shelf_life_days,default_cost_centavos,is_active
1,VEG-001,,Pechay,Leafy,kg,2000,3,4500,1
1,VEG-002,,Tomatoes,Fruiting,kg,1500,5,6000,1
```

**Suppliers:**

```csv
schema_version,name,contact_name,phone,notes,is_active
1,Jaro Vegetable Trading,Aling Nena,09171234567,Delivers Tue/Fri,1
```

**Opening stock / lots:**

```csv
schema_version,product_sku,lot_code,received_at,expires_at,quantity_milli,unit_cost_centavos,supplier_name,note
1,VEG-001,L-0412,2026-12-13,2026-12-16,2500,4500,Jaro Vegetable Trading,Opening balance
1,VEG-002,L-0418,2026-12-13,2026-12-18,1000,6000,Jaro Vegetable Trading,Opening balance
```

**Movements:**

```csv
schema_version,occurred_at,type,product_sku,lot_code,quantity_milli,unit_cost_centavos,reason,note,reference,idempotency_key
1,2026-12-13T08:42:00+08:00,issue,VEG-001,L-0412,-500,,,Transfer to stall 2,ISS-2026-000456,import:job123:1
1,2026-12-13T18:10:00+08:00,waste,VEG-001,L-0412,-750,,Wilting / trim,,WST-2026-000078,import:job123:2
```

**Why signed quantities:** the ledger stores `issue`/`waste` as negative `quantity_milli` and `receive`/`return` as positive. Importing signed values avoids a hidden sign flip and makes the row legible to anyone who knows the schema. The UI displays the absolute value plus the type.

### 5.5 Validation and dry-run

The dry-run is not a schema check. It must **replay the rows against the current ledger** so the user sees what would happen.

| Check             | Examples                                                                                                                                        |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Shape             | Required headers, schema version, max columns/rows, UTF-8, no NUL bytes.                                                                        |
| Types             | Integer `quantity_milli`, integer `unit_cost_centavos`, ISO date, enum `type`/`unit`.                                                           |
| References        | Product SKU exists; supplier name/id exists; lot `(product, lot_code)` unique; movement lot matches product.                                    |
| Business rules    | Receive > 0; issue/waste < 0; reason required for waste/adjust; receive requires lot + unit cost; expiry ≥ received; no negative cost.          |
| Ledger simulation | Apply rows in `occurred_at` order per lot; reject an issue/waste that would take a lot below zero; show the running balance at the failing row. |
| Duplicates        | Same file SHA-256; same natural key; same idempotency key; same `(lot, occurred_at, type, qty)` heuristic → warning.                            |
| Precision         | Quantity max 3 decimals; money max 2 decimals; reject `1.2345 kg` or `₱12.345`; reject scientific notation; reject `NaN`/`Infinity`.            |
| Dates             | ISO `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm:ss+08:00`; reject `01/02/2026` unless the user picks a locale; treat the business date as Asia/Manila.    |

**Preview response (shape):**

```json
{
  "jobId": "imp_01J...",
  "status": "preview_ready",
  "counts": { "rows": 120, "valid": 117, "warnings": 2, "errors": 1 },
  "errors": [
    {
      "row": 44,
      "column": "product_sku",
      "code": "unknown_sku",
      "severity": "error",
      "message": "No product with SKU VEG-999.",
      "rawValue": "VEG-999"
    }
  ],
  "preview": [{ "row": 2, "action": "create", "summary": "Pechay / L-0412 / 2.500 kg" }]
}
```

**Row-level error CSV:** `row_number,column,code,severity,message,raw_value,suggestion`. Downloadable; it must preserve the original row number (including the header line) so the user can fix the source.

### 5.6 Apply

- **Order:** suppliers → products → lots → movements. Movements are sorted by `occurred_at` per lot so the overdraw trigger sees the intended sequence.
- **Transaction:** one Postgres transaction for the whole job (up to the synchronous limit). Any error rolls back everything. The job row records `failed` with the failing row.
- **Idempotency:** `import_jobs (org_id, idempotency_key)` unique; `source_file_sha256` unique per org+kind (or a warning). Re-applying the same job returns the stored result, not a second insert.
- **Row idempotency:** deterministic `movements.idempotency_key = 'import:<job>:<row>'`; product upsert by `(org_id, sku)`; lot by `(org_id, product_id, lot_code)`.
- **Modes:** `create_only` (fail on existing), `upsert` (update allowed fields), `dry_run` (no writes). Default `create_only` for movements; `upsert` for products/suppliers.
- **Chunking:** above 20k rows, apply in batches of 500–1,000 with a `job_row` status, a resumable cursor and a final "complete" step. Never report success until every batch is applied. A partial apply is visible and resumable, not silent.
- **Opening stock:** create a `receive` movement with `reason = 'Opening balance'`, `reference = 'IMPORT-<job>'`, and the lot's `received_at` as the opening date. This respects the ledger (no new movement type) and can be filtered in reports. Warn that opening stock appears as a receive.
- **Preview is stored, but apply re-validates.** The ledger may have changed between preview and apply; re-run the critical checks in the transaction.

### 5.7 Export

| Format          | Best for                                        | Rules                                                                                                                        |
| --------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **CSV**         | Accountant, spreadsheet, interoperability.      | UTF-8 with BOM for Excel; CRLF; RFC 4180 quoting; formula-injection prefix; stream the response.                             |
| **XLSX**        | Human-readable workbook with types and filters. | ExcelJS (MIT); frozen header, auto-filter, column widths, numeric cells, `_meta` sheet with schema/version/filters/checksum. |
| **PDF**         | Issued documents (GRN, receipt, invoice, SOA).  | Render from the snapshot; embed fonts; page numbers; no live data.                                                           |
| **JSON backup** | Recovery and migration.                         | One file per entity plus `manifest.json`; schema version; counts; SHA-256 per file; exclusions list.                         |
| **ZIP**         | A backup with attachments.                      | Stream or store in Supabase Storage and return a short-lived signed URL; include `SHA256SUMS`.                               |

**Export metadata:**

- `schema_version`, `app_version`, `org_id`, `generated_at`, `generated_by`, `filters`, `row_count`, `checksum`.
- For CSV, put metadata in the `X-Export-*` response headers and the audit log; do not add a comment preamble that breaks parsers. For XLSX, use a `_meta` sheet. For a ZIP/backup, `manifest.json`.
- **Filenames:** `<org-slug>_movements_2026-12-01_2026-12-13_20261213T1430Z.csv`; ASCII, no spaces, no PII, no secrets. `Content-Disposition: attachment; filename="..."`.
- **Checksums:** SHA-256 per file; `X-Checksum-Sha256` for a single stream; `SHA256SUMS` inside a ZIP.
- **PII/secrets:** exclude `ai_providers.api_key_ciphertext/iv/tag/last4`, any auth token/session, `idempotency_keys.response_json`, and `SUPABASE_*`/`APP_SECRET`/`AI_SECRET_KEY`. Include user email only for an owner/admin backup, never in a staff export. Exclude attachment blobs from a JSON backup unless explicitly requested; include the manifest.
- **Volume:** stream CSV and XLSX (Vercel's buffered response limit is 4.5 MB; streamed responses are exempt). For a large backup, generate in Storage and return a signed URL, not a function response.

### 5.8 Attachments

| Decision  | Recommendation                                                                                                                                                                                                                                                                                                                                                  |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bucket    | Private `documents` bucket; never public.                                                                                                                                                                                                                                                                                                                       |
| Path      | `org/{org_id}/documents/{document_id}/{uuid}.{ext}`; random object name, original filename in the DB.                                                                                                                                                                                                                                                           |
| Types     | `image/jpeg`, `image/png`, `image/webp`, `application/pdf`; no SVG/HTML/executables.                                                                                                                                                                                                                                                                            |
| Size      | 5 MB per file (bucket limit); compress phone photos before upload.                                                                                                                                                                                                                                                                                              |
| Access    | RLS on `storage.objects`; signed URLs (60 s view, 5 min upload); no public URL.                                                                                                                                                                                                                                                                                 |
| Integrity | Store `sha256`, `mime_type`, `size_bytes`, `uploaded_by`; verify magic bytes server-side.                                                                                                                                                                                                                                                                       |
| Serving   | Images inline with `nosniff`; PDFs as `Content-Disposition: attachment`; never render untrusted HTML/SVG.                                                                                                                                                                                                                                                       |
| Scanning  | **Supabase's security policy says Storage does not sanitize files; no built-in malware scanning is documented** ([Supabase SECURITY.md](https://github.com/supabase/storage/blob/master/SECURITY.md)). For MVP, restrict to authenticated staff uploads of photos/PDFs and do not parse PDFs server-side. Add ClamAV/scanning before accepting outside uploads. |
| Retention | Follow the document's 5-year retention; soft-delete only; purge the object only after the retention decision.                                                                                                                                                                                                                                                   |
| Privacy   | Attachments may contain PII; keep the bucket private, log access, and exclude blobs from staff exports.                                                                                                                                                                                                                                                         |

**Storage policy sketch:**

```sql
create policy "documents_read" on storage.objects
for select to authenticated
using (
  bucket_id = 'documents'
  and public.is_org_member((storage.foldername(name))[2])
);

create policy "documents_upload" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'documents'
  and (storage.foldername(name))[1] = 'org'
  and public.has_org_role(
    (storage.foldername(name))[2],
    array['owner','admin','manager','staff']
  )
);
```

**Verified:** a private bucket is not served by public URL; access requires a signed URL or an authenticated request; a signed URL skips the policy check until it expires ([Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control); [serving downloads](https://supabase.com/docs/guides/storage/serving/downloads)). **Verified:** the Free plan's global file-size limit is 50 MB; per-bucket limits can be lower ([Supabase upload limits](https://supabase.com/docs/guides/storage/uploads/file-limits)).

### 5.9 What this is not

This is not a DMS. Do not build OCR, auto-classification, e-signature, approval chains, arbitrary folder trees, or a customer-facing document portal. The stall's jobs are: record stock, print the slip, attach the proof, export for the accountant, restore after a loss. Anything that does not serve those jobs is scope creep.

---

## 6. Recommended architecture for this codebase

### 6.1 Shape

```text
Browser (PWA)
  ├── document draft / issue UI
  ├── Dexie: document cache, document outbox, number blocks, attachment outbox
  └── print route (HTML/CSS) ── window.print() / share PDF
        │ fetch /api/documents, /api/imports, /api/exports
        ▼
Next.js route handlers
  ├── requireAuth(permission) + org scope
  ├── zod validation
  ├── @vis/db repositories (SQL only there)
  └── error envelope
        │
        ▼
Supabase Postgres + Storage
  ├── documents / document_lines / document_events
  ├── document_series / document_number_blocks
  ├── org_document_profiles / device_registrations
  ├── import_jobs / import_job_errors
  ├── document_attachments → storage.objects (private bucket)
  └── existing movements / lots / products / suppliers
```

The existing boundaries hold: SQL in `packages/db`, HTTP concerns in `apps/web/app/api`, Dexie in `apps/web/lib/offline`, presentation in the app. Do not put document SQL in a route handler.

### 6.2 Data model

**`org_document_profiles`** — one row per organisation; the legal seller profile.

| Column                                       | Type                            | Notes                                         |
| -------------------------------------------- | ------------------------------- | --------------------------------------------- |
| `org_id`                                     | `text` PK → `organizations(id)` | One profile per org.                          |
| `legal_name`                                 | `text not null`                 | As on the BIR COR; separate from `storeName`. |
| `trade_name`                                 | `text`                          | Optional display name.                        |
| `tin`                                        | `text`                          | Nullable until verified.                      |
| `tin_type`                                   | `text`                          | `vat`, `non_vat`, `exempt`, `none`.           |
| `branch_code`                                | `text default '00000'`          | 5 digits.                                     |
| `registered_address`                         | `text`                          | The address where the invoice is used.        |
| `contact_phone` / `contact_email`            | `text`                          | Optional.                                     |
| `logo_path`                                  | `text`                          | Storage path; private.                        |
| `is_bir_registered`                          | `integer default 0`             | Gate for invoice fields.                      |
| `atp_number` / `atp_date`                    | `text`                          | Manual invoices.                              |
| `ptu_number` / `accn` / `permit_valid_until` | `text`                          | POS/CAS.                                      |
| `invoice_legend`                             | `text`                          | Default the supplementary legend.             |
| `footer_text`                                | `text`                          | Optional.                                     |
| `default_paper`                              | `text`                          | `80mm`, `58mm`, `a4`, `a5`.                   |
| `show_bir_fields`                            | `integer default 0`             | Only when verified.                           |
| `created_at` / `updated_at`                  | `text`                          | ISO-8601.                                     |

**`document_templates` (phase 3, optional — the MVP uses code-defined templates).** A row is a named layout variant: `id`, `org_id`, `doc_type`, `name`, `paper` (`80mm`/`58mm`/`a4`/`a5`), `version`, `layout_json`, `is_active`, `created_at`. The issued document stores `template_version` plus the full `snapshot_json`, so changing a template never changes an issued document. For the MVP, do **not** build a template editor: the layouts are code, and the organisation profile supplies the legal name, logo, footer and paper default. Add this table only when the owner actually needs more than one layout per document type.

**`document_series`** — the counter per org/doc type.

| Column                      | Type                        | Notes                                                                                         |
| --------------------------- | --------------------------- | --------------------------------------------------------------------------------------------- |
| `id`                        | `text` PK                   |                                                                                               |
| `org_id`                    | `text not null`             |                                                                                               |
| `doc_type`                  | `text not null`             | `grn`, `issue`, `waste`, `adjust`, `reorder`, `po`, `soa`, `dr`, `invoice`, `void`, `refund`. |
| `prefix`                    | `text not null`             | `GRN`, `ISS`, `WST`, `ADJ`, `INV`.                                                            |
| `pad_width`                 | `integer default 6`         | 4–12.                                                                                         |
| `next_number`               | `bigint not null default 1` | Never reset.                                                                                  |
| `max_number`                | `bigint`                    | BIR approved upper bound; null = internal only.                                               |
| `is_active`                 | `integer default 1`         |                                                                                               |
| `created_at` / `updated_at` | `text`                      |                                                                                               |

Indexes/constraints: `unique (org_id, doc_type, prefix)`; `check (next_number > 0)`; `check (max_number is null or next_number <= max_number + 1)`.

**`document_number_blocks`** — offline allocation.

| Column                                        | Type                           | Notes                                     |
| --------------------------------------------- | ------------------------------ | ----------------------------------------- |
| `id`                                          | `text` PK                      |                                           |
| `org_id`                                      | `text not null`                |                                           |
| `series_id`                                   | `text` → `document_series(id)` |                                           |
| `device_id`                                   | `text not null`                |                                           |
| `start_number` / `end_number` / `next_number` | `bigint not null`              | `start <= next <= end + 1`.               |
| `status`                                      | `text`                         | `open`, `exhausted`, `closed`, `revoked`. |
| `allocated_at` / `closed_at`                  | `text`                         |                                           |
| `created_by`                                  | `text`                         |                                           |

Constraints: `unique (series_id, start_number)`; `unique (series_id, end_number)`; optionally an exclusion constraint on the int8range to make overlap impossible (`btree_gist`). The allocator transaction is the primary guard; the exclusion constraint is the backstop.

**`documents`** — the issued/draft record.

| Column                                                                          | Type                           | Notes                                                                                                                                         |
| ------------------------------------------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                                                            | `text` PK                      | Server or client UUID.                                                                                                                        |
| `org_id`                                                                        | `text not null`                |                                                                                                                                               |
| `client_id`                                                                     | `text not null`                | Offline idempotency.                                                                                                                          |
| `doc_type`                                                                      | `text not null`                |                                                                                                                                               |
| `series_id`                                                                     | `text` → `document_series(id)` |                                                                                                                                               |
| `document_number`                                                               | `bigint`                       | Null for draft.                                                                                                                               |
| `number_text`                                                                   | `text`                         | Zero-padded display.                                                                                                                          |
| `status`                                                                        | `text`                         | `draft`, `issued`, `void`, `refunded`.                                                                                                        |
| `issued_at` / `occurred_at`                                                     | `text`                         | Device vs business time.                                                                                                                      |
| `device_id` / `block_id`                                                        | `text`                         |                                                                                                                                               |
| `source_type` / `source_id`                                                     | `text`                         | `movement`, `import`, `manual`, `sale`.                                                                                                       |
| `supplier_id`                                                                   | `text` → `suppliers(id)`       |                                                                                                                                               |
| `customer_name` / `customer_tin` / `customer_address`                           | `text`                         | Optional; no customer table yet.                                                                                                              |
| `currency`                                                                      | `text default 'PHP'`           |                                                                                                                                               |
| `subtotal_centavos` / `discount_centavos`                                       | `bigint`                       | Integer centavos. Define `subtotal` as VAT-exclusive for a VAT invoice and gross for non-VAT; the totals check below assumes that definition. |
| `tax_mode`                                                                      | `text`                         | `none`, `non_vat`, `vat`, `mixed`.                                                                                                            |
| `taxable_centavos` / `tax_centavos` / `exempt_centavos` / `zero_rated_centavos` | `bigint`                       | Zeros for internal docs.                                                                                                                      |
| `total_centavos`                                                                | `bigint`                       |                                                                                                                                               |
| `amount_tendered_centavos` / `change_centavos`                                  | `bigint`                       | Later sales.                                                                                                                                  |
| `payment_method`                                                                | `text`                         | `cash`, `gcash`, `bank`, `credit`, `none`.                                                                                                    |
| `reason` / `note` / `reference`                                                 | `text`                         |                                                                                                                                               |
| `template_version`                                                              | `integer default 1`            |                                                                                                                                               |
| `snapshot_json`                                                                 | `text not null`                | Immutable render data.                                                                                                                        |
| `content_hash`                                                                  | `text not null`                | SHA-256 of canonical JSON.                                                                                                                    |
| `voided_at` / `voided_by` / `void_reason`                                       | `text`                         |                                                                                                                                               |
| `original_document_id`                                                          | `text` → `documents(id)`       | Void/refund link.                                                                                                                             |
| `reprint_count`                                                                 | `integer default 0`            |                                                                                                                                               |
| `created_by` / `created_at` / `updated_at`                                      | `text`                         |                                                                                                                                               |

Constraints/indexes:

- `unique (org_id, client_id)`.
- Partial unique `unique (org_id, series_id, document_number) where document_number is not null`.
- `check (status <> 'issued' or (document_number is not null and issued_at is not null))`.
- `check (status <> 'draft' or document_number is null)`.
- `check (status <> 'void' or (voided_at is not null and void_reason is not null))`.
- `check (total_centavos = subtotal_centavos - discount_centavos + tax_centavos)` (for non-VAT, `tax_centavos = 0`).
- Indexes: `(org_id, doc_type, issued_at desc)`, `(org_id, status, issued_at desc)`, `(org_id, supplier_id, issued_at desc)`, `(org_id, occurred_at desc)`.

**`document_lines`** — the frozen lines.

| Column                                       | Type                                        | Notes                                 |
| -------------------------------------------- | ------------------------------------------- | ------------------------------------- |
| `id`                                         | `text` PK                                   |                                       |
| `org_id`                                     | `text not null`                             | Denormalised for RLS.                 |
| `document_id`                                | `text` → `documents(id) on delete cascade`  |                                       |
| `line_no`                                    | `integer not null`                          |                                       |
| `movement_id`                                | `text` → `movements(id) on delete restrict` | Nullable.                             |
| `product_id` / `lot_id`                      | `text`                                      | Nullable; snapshot survives deletion. |
| `description`                                | `text not null`                             | Snapshot, not a live join.            |
| `quantity_milli`                             | `bigint not null`                           | Signed; `<> 0`.                       |
| `unit`                                       | `text not null`                             |                                       |
| `unit_cost_centavos` / `unit_price_centavos` | `bigint`                                    | Cost for internal; price for sales.   |
| `line_total_centavos`                        | `bigint not null`                           | Rounded half away from zero.          |
| `tax_code`                                   | `text`                                      | `none`, `vat`, `exempt`, `zero`.      |
| `note`                                       | `text`                                      |                                       |

Indexes: `unique (document_id, line_no)`, `(movement_id)`, `(document_id)`.

**`document_events`** — append-only audit trail: `issued`, `printed`, `reprinted`, `voided`, `refunded`, `synced`, `number_allocated`, `number_spoiled`, `attachment_added`. Columns: `id`, `org_id`, `document_id`, `event_type`, `actor_id`, `actor`, `detail_json`, `created_at`. Index `(document_id, created_at)`, `(org_id, event_type, created_at)`.

**`document_attachments`** — metadata for Storage objects. Columns: `id`, `org_id`, `document_id`, `movement_id`, `kind`, `storage_path`, `file_name`, `mime_type`, `size_bytes`, `sha256`, `uploaded_by`, `created_at`, `deleted_at`. `storage_path` unique; indexes `(org_id, document_id)`, `(org_id, created_at desc)`.

**`import_jobs`** — `id`, `org_id`, `kind`, `status`, `mode`, `file_name`, `storage_path`, `file_sha256`, `schema_version`, `row_count`, `valid_count`, `warning_count`, `error_count`, `idempotency_key`, `mapping_json`, `result_json`, `created_by`, `created_at`, `started_at`, `finished_at`. Unique `(org_id, idempotency_key)`; index `(org_id, created_at desc)`.

**`import_job_errors`** — `id`, `job_id`, `row_number`, `column_name`, `code`, `severity`, `message`, `raw_value`. Index `(job_id, severity, row_number)`.

**`device_registrations`** — `id` (device UUID), `org_id`, `name`, `platform`, `last_seen_at`, `status`, `created_by`, `created_at`. Unique `(org_id, id)`.

**Allocator SQL sketch:**

```sql
create or replace function public.allocate_document_block(
  p_org text,
  p_doc_type text,
  p_device text,
  p_size integer
) returns table (block_id text, start_number bigint, end_number bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_series public.document_series%rowtype;
  v_start bigint;
  v_id text := 'blk_' || replace(gen_random_uuid()::text, '-', '');
begin
  if p_size < 1 or p_size > 1000 then
    raise exception 'invalid_block_size';
  end if;

  select * into v_series
  from document_series
  where org_id = p_org and doc_type = p_doc_type and is_active = 1
  for update;

  if not found then raise exception 'series_not_found'; end if;

  v_start := v_series.next_number;
  if v_series.max_number is not null and v_start + p_size - 1 > v_series.max_number then
    raise exception 'series_exhausted';
  end if;

  update document_series
  set next_number = v_start + p_size, updated_at = now()::text
  where id = v_series.id;

  insert into document_number_blocks
    (id, org_id, series_id, device_id, start_number, end_number, next_number,
     status, allocated_at, created_by)
  values
    (v_id, p_org, v_series.id, p_device, v_start, v_start + p_size - 1, v_start,
     'open', now()::text, p_device);

  return query select v_id, v_start, v_start + p_size - 1;
end;
$$;

-- Server-only: the API calls this with the service role after auth.
revoke all on function public.allocate_document_block(text, text, text, integer) from public;
grant execute on function public.allocate_document_block(text, text, text, integer) to service_role;
```

**Immutability trigger sketch:**

```sql
create or replace function public.prevent_issued_document_mutation()
returns trigger language plpgsql as $$
begin
  if old.status = 'issued' and new.status = 'issued' then
    if new.document_number is distinct from old.document_number
       or new.snapshot_json is distinct from old.snapshot_json
       or new.total_centavos is distinct from old.total_centavos then
      raise exception 'issued documents are immutable';
    end if;
  end if;
  return new;
end;
$$;
```

The only allowed updates on an issued document are the void/refund bookkeeping fields and `reprint_count`; the trigger should allow those and reject everything else.

### 6.3 API routes

| Method | Route                                                | Permission                                          | Purpose                                                |
| ------ | ---------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------ |
| GET    | `/api/documents`                                     | `view_movements`                                    | Filtered list (type/status/date/supplier), paginated.  |
| POST   | `/api/documents`                                     | `record_movements`                                  | Create a draft or issue a document with its movements. |
| GET    | `/api/documents/[id]`                                | `view_movements`                                    | Document, lines, events, attachments.                  |
| POST   | `/api/documents/[id]/void`                           | `record_movements` + owner/admin/manager            | Void with a reason; create the void event.             |
| POST   | `/api/documents/[id]/reprint`                        | `record_movements`                                  | Log a reprint; return the print payload.               |
| GET    | `/api/documents/[id]/pdf`                            | `view_movements`                                    | Server PDF (phase 2).                                  |
| POST   | `/api/documents/sync`                                | `record_movements`                                  | Offline batch, max 50; per-item results.               |
| GET    | `/api/document-series`                               | `manage_settings`                                   | List series and remaining blocks.                      |
| POST   | `/api/document-series/[type]/allocate`               | `record_movements`                                  | Allocate a block to a device.                          |
| POST   | `/api/imports`                                       | `manage_catalog`                                    | Create an import job and get an upload URL.            |
| POST   | `/api/imports/[id]/preview`                          | `manage_catalog`                                    | Parse, validate, simulate; store errors.               |
| POST   | `/api/imports/[id]/apply`                            | `manage_catalog`                                    | Transactional apply.                                   |
| GET    | `/api/imports/[id]`                                  | `manage_catalog`                                    | Status and counts.                                     |
| GET    | `/api/imports/[id]/errors.csv`                       | `manage_catalog`                                    | Row-level error report.                                |
| GET    | `/api/exports/[entity]`                              | `view_reports` (staff) / `manage_settings` (backup) | Stream CSV/XLSX.                                       |
| POST   | `/api/exports/backup`                                | `manage_settings` + owner/admin                     | JSON/ZIP backup via Storage + signed URL.              |
| POST   | `/api/documents/[id]/attachments/upload-url`         | `record_movements`                                  | Signed upload URL.                                     |
| POST   | `/api/documents/[id]/attachments`                    | `record_movements`                                  | Confirm metadata after upload.                         |
| GET    | `/api/documents/[id]/attachments/[attachmentId]/url` | `view_movements`                                    | Short-lived signed view URL.                           |

**Contract:** these routes are **not** in the frozen v0.1.0 API contract. Adding them needs an SSOT decision and a contract amendment before implementation. The existing permission names are reused to avoid expanding RBAC; a later `manage_documents`/`export_data` permission can be added if the owner wants finer control.

### 6.4 RLS and immutability

The browser should not write documents directly. All writes go through the authenticated API route, which uses the service-role connection after `requireAuth` and org scoping. RLS is defense in depth for any direct Supabase client.

| Table                               | Select                                    | Write                                                           |
| ----------------------------------- | ----------------------------------------- | --------------------------------------------------------------- |
| `documents`                         | `is_org_member(org_id)` or platform admin | No authenticated insert/update/delete; server only.             |
| `document_lines`                    | via parent document membership            | Server only.                                                    |
| `document_events`                   | via parent document membership            | Server only.                                                    |
| `document_attachments`              | `is_org_member(org_id)`                   | Server only (metadata); Storage upload via signed URL + policy. |
| `document_series`                   | owner/admin/manager                       | Server only.                                                    |
| `document_number_blocks`            | owner/admin/manager                       | Server only.                                                    |
| `org_document_profiles`             | `is_org_member(org_id)`                   | Owner/admin (settings); server validates.                       |
| `import_jobs` / `import_job_errors` | owner/admin/manager                       | Server only.                                                    |
| `device_registrations`              | owner/admin/manager                       | Server only (or owner/admin for naming).                        |

**Why no authenticated update policy:** an issued document is immutable. Void/reprint/refund are server commands that write the allowed fields and an event; they are not a generic PATCH. The service role bypasses RLS, so the route's permission check is the real gate.

### 6.5 PDF and print: choose the smallest tool

| Option                          | License     | Weight                                       | Layout control            | Offline          | Verdict                                                     |
| ------------------------------- | ----------- | -------------------------------------------- | ------------------------- | ---------------- | ----------------------------------------------------------- |
| **HTML/CSS + `window.print()`** | Browser     | 0                                            | Full CSS, print media     | Yes              | **MVP.** A4, A5, 58/80 mm; "Save as PDF".                   |
| **`@react-pdf/renderer`**       | MIT         | Moderate                                     | React/flexbox, pagination | Client or server | **Phase 2 server PDF.** Good for A4 and 80 mm; embed fonts. |
| **`pdf-lib`**                   | MIT         | Small                                        | Manual text/lines         | Client or server | Alternative for simple 80 mm; more layout code.             |
| **Playwright/Puppeteer**        | Open source | Chromium ~280 MB; Vercel 250 MB bundle limit | Exact HTML→PDF            | Server only      | **Avoid.** Cold start/memory not justified for a receipt.   |

**Verified:** Vercel Functions have a 250 MB uncompressed bundle limit, and its docs note that Puppeteer's Chrome download is about 280 MB and recommend `puppeteer-core` + `@sparticuz/chromium` if PDF generation is unavoidable ([Vercel limits](https://vercel.com/docs/functions/limitations)). **Verified:** pdf-lib and React-PDF are MIT. **Inferred:** for this product, a server PDF is a convenience for sharing/archiving, not the primary print path. The primary path is the local HTML print view, which also works offline.

**Recommended:** ship the HTML print route first. Add `GET /api/documents/[id]/pdf` with React-PDF in phase 2, store the generated PDF in Storage, and share it via a signed URL or Web Share. Do not add Chromium.

**Print routes are pages, not API routes:** `/documents/[id]/print?format=80mm|58mm|a4|a5` renders the frozen snapshot with the matching print stylesheet; `/documents/[id]` is the on-screen detail. Keeping the print route server-rendered means the same HTML works on a desktop browser, an Android print-service app and a PDF save, and it does not require a client-side PDF library.

### 6.6 Dexie changes

Add a version 3 schema (the existing DB is at version 2):

```ts
this.version(3).stores({
  apiCache: "key, updatedAt",
  catalog: "key",
  outbox: "++id, &idempotencyKey, orgId, status, createdAt",
  meta: "key",
  documents: "id, &clientId, orgId, type, status, issuedAt",
  documentLines: "id, documentId",
  numberBlocks: "id, orgId, seriesId, deviceId, status",
  documentOutbox: "++id, &clientId, orgId, status, createdAt",
  attachmentOutbox: "++id, &clientId, orgId, status, createdAt",
});
```

- `numberBlocks` stores `start`, `end`, `next`, `status`; the issue flow reads and increments it in a Dexie transaction.
- `documentOutbox` stores the full snapshot (not a reference to a live row) so a reload can print the same document.
- `attachmentOutbox` stores compressed blobs; upload after sync; remove only after the server confirms the attachment metadata.
- The existing `queue.ts` policy (batch limit 50, match by idempotency key, conflict stays visible) is the right pattern; add a parallel `documentQueue.ts` rather than overloading the movement queue.

### 6.7 Staged roadmap

| Slice                            | Scope                                                                                                                                                                         | Why this order                                                                        | Exit criteria                                                                                      |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| **0. Decisions**                 | Owner answers the eight decisions; BIR status; printer hardware.                                                                                                              | A wrong legal assumption is expensive; a wrong printer assumption is merely annoying. | Signed-off profile fields and hardware choice.                                                     |
| **1. MVP operational documents** | Document profile settings; series + blocks; issue GRN/issue/waste/adjust from movements; A4 + 80 mm HTML print; reprint/void; Dexie outbox; audit events; RLS.                | Delivers the visible value (a receipt for a movement) with no BIR claim.              | A movement can be printed, reloaded offline, synced once, reprinted as COPY, voided with a reason. |
| **2. Import/export hardening**   | CSV import for products/suppliers/opening stock/movements with dry-run and ledger simulation; CSV/XLSX export; row errors; idempotency; attachments; JSON backup + checksums. | The owner needs to load the catalog and give the accountant a file.                   | A bad row rolls back; a re-run does not duplicate; Excel opens the export with correct accents.    |
| **3. Sales and BIR (gated)**     | Sales module (price, payment, customer optional); BIR invoice profile; ATP/PTU/AC field set; official invoice layout; SOA/DR/PO.                                              | Only after the owner confirms registration and the accountant signs the layout.       | A BIR-verified invoice prints with the correct authority, serial, fields and retention.            |
| **4. Optional**                  | Server PDF, QR verification, virus scanning, PO workflow, email/WhatsApp sharing, printer management.                                                                         | Convenience, not core.                                                                | Each is independently useful and does not weaken the ledger.                                       |

**Effort is not estimated here.** Any week count would be a hypothesis; the slices are ordered by dependency and risk, not by calendar.

---

## 7. Acceptance criteria and test plan

### 7.1 First industry-grade slice — acceptance criteria

1. **Receipt for a movement.** From a `receive`, `issue`, `waste` or `adjust` movement, "Print slip" opens a preview, allocates a number from the correct series, prints A4 or 80 mm, stores the document + line snapshots + event, and lists it under Documents. The printed total matches the movement(s) and the ledger.
2. **A4 + 80 mm.** Both layouts render with the correct page size, safe margins, line wrapping, totals and page numbers; 80 mm content fits 72 mm; a 40-line GRN paginates without cutting a line or the totals. A 58 mm variant fits 48 mm (optional but tested).
3. **PDF.** "Download PDF" produces a file whose text matches the preview, with embedded fonts and the document number in the filename. The MVP may use browser print-to-PDF; a server PDF, if present, is byte-stable for the same snapshot.
4. **Reprint/void.** A reprint shows `COPY`/`REPRINT`, the reprint timestamp and the copy number, and logs an event. A void requires a reason, keeps the original, marks it `VOID`, creates a void record and excludes it from active totals. A replacement gets a new number.
5. **CSV import with dry-run.** Upload a products/suppliers/opening-stock/movements CSV; see valid/warning/error counts and row-level errors; apply is transactional; a bad row rolls back everything; re-applying the same job is idempotent. A movement import that would overdraw a lot is rejected with the running balance.
6. **CSV/XLSX export.** A filtered movements export streams; XLSX opens in Excel with numeric cells and a frozen header; Hiligaynon/Tagalog accents survive; money and quantities are exact; formula-injection prefixes are neutralised.
7. **Offline print.** With the network disabled, issue a receipt, print it, reload the app, find it still queued, reconnect, and sync it exactly once. The number is unique; a second device's block is disjoint; an exhausted block blocks issuance instead of guessing.
8. **Security and privacy.** RLS blocks cross-org reads; a signed URL expires; an attachment cannot be fetched from another org; an export excludes AI keys, auth secrets and idempotency response bodies; a staff export does not include member emails.

### 7.2 Test matrix

| Layer                 | Tests                                                                                                                                                                                                                                                                      | Evidence                                                                                     |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **Unit**              | Number formatting/padding; decimal-string to integer parsing; rounding half away from zero; CSV escaping and formula prefix; snapshot hash stability; document state machine (draft→issued→void/refunded); block arithmetic.                                               | Vitest, pure functions.                                                                      |
| **Database**          | Unique `(org_id, series_id, document_number)`; unique `(org_id, client_id)`; allocator concurrency (two parallel calls get disjoint blocks); immutability trigger; void fields allowed; import transaction rollback; RLS for each new table; storage policy with two orgs. | Vitest + disposable Postgres (`pnpm db:test:setup`).                                         |
| **API**               | 401/403/404/409/422; idempotent replay; number outside block; block revoked; reprint/void; signed URL expiry; import preview/apply; export content type and filename.                                                                                                      | Route-handler tests with the existing harness.                                               |
| **UI/E2E**            | Print media emulation; A4/80 mm snapshots; 390 px and 1440 px; offline via `context.setOffline`; reload during outbox; reprint/void flows; error CSV download.                                                                                                             | Playwright (`playwright-core` is already a dev dependency; the repo has `scripts/qa-*.mjs`). |
| **Golden files**      | CSV import fixtures (valid, bad unit, bad precision, negative stock, duplicate); XLSX export opened/parsed; PDF text extraction.                                                                                                                                           | Fixtures in the repo; compare hashes where stable.                                           |
| **Hardware (manual)** | 80 mm and 58 mm thermal; A4 mono laser; Android RawBT; iOS AirPrint/PDF share; barcode scan at 203 dpi; cutter and paper feed.                                                                                                                                             | A short checklist with photos; not automatable.                                              |
| **Performance**       | 10k-row preview under a stated budget; 5k-row streamed export; PDF under 2 s; memory flat on a 4.5 MB body.                                                                                                                                                                | Measure, do not assume; label as measured.                                                   |
| **Accessibility**     | Print preview headings/table semantics; contrast in mono; keyboard path to print/void; no color-only status.                                                                                                                                                               | Axe + manual.                                                                                |

### 7.3 Hardware checklist

- Print the same 80 mm receipt on at least two printer models (576-dot and 512-dot heads); check the right edge, the cutter and the feed.
- Print a 58 mm receipt; check that the lot line wraps instead of clipping.
- Print A4 on a mono laser; check that the table header repeats on page 2 and the totals are not orphaned.
- Scan the Code 128/QR at 203 dpi from 15–30 cm; check the quiet zone.
- Print from Android Chrome via RawBT; confirm the intent opens, the receipt is not truncated, and the free-version notice is acceptable.
- Print from iOS via AirPrint or share the PDF; confirm there is no Web Bluetooth promise in the UI.
- Print with the network off; confirm the local HTML route and the queued document.

---

## 8. Risks, open questions and sources

### 8.1 Risks

| Risk                                                              | Likelihood                | Impact                               | Mitigation                                                                                                 |
| ----------------------------------------------------------------- | ------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| The app prints "Invoice" for an unregistered/unauthorised seller. | Medium                    | High (BIR penalty, invalid document) | Gate behind a verified `org_document_profiles`; default operational legend; no free-text title.            |
| A non-VAT seller prints a VAT invoice.                            | Low–medium                | High (VAT + 50% surcharge)           | `tin_type` is explicit; `tax_mode` cannot be `vat` unless the profile is VAT; no auto-VAT from prices.     |
| Offline duplicate numbers.                                        | Low with blocks           | High (two papers, same number)       | Disjoint blocks, unique constraint, no renumbering, conflict UI.                                           |
| A lost device with an open block.                                 | Low                       | Medium                               | Revoke block; existing documents valid; report unused range; new block on a new device.                    |
| The owner expects a sales receipt but the ledger has no sale.     | High                      | Medium (scope surprise)              | Decision 1; explicitly label issue slips as internal; phase 3 sales.                                       |
| Thermal print is cut off or illegible.                            | Medium                    | Medium                               | Design to 72/48 mm; test two printers; 9 pt mono floor; no gray fills.                                     |
| CSV import corrupts stock.                                        | Medium                    | High                                 | Dry-run with ledger simulation; transaction; idempotency; row errors; backups.                             |
| Attachment malware.                                               | Low (authenticated staff) | Medium                               | Private bucket, type/size limits, magic-byte checks, no PDF parsing; add scanning before external uploads. |
| BIR rules change again (thresholds, CWT, e-invoicing).            | Medium                    | Medium                               | Date-stamp the brief; keep legal fields configurable; re-check before phase 3; cite the issuance.          |
| PII in exports/attachments.                                       | Medium                    | Medium                               | Exclude by default; role-scoped exports; private bucket; retention.                                        |

### 8.2 Open questions (non-owner)

- Does the stall's RDO treat a vegetable-only seller as `EXEMPT` from both VAT and percentage tax (RMO 24-2023's example), or as subject to percentage tax with an SSPT/exempt breakdown? This changes the invoice footer and should be confirmed in writing.
- Does the BIR require the non-VAT invoice to print the "not valid for claim of input tax" phrase, or only supplementary documents? The 2026 sample layout prints it; the formal text attaches it to supplementary documents. Confirm the layout with the RDO.
- Is the stall a BMBE? BMBE income-tax treatment is separate from invoicing; confirm with the RDO/accountant.
- Will the owner use one device or several to issue documents? The block size and conflict UX depend on it.
- Is the printer Bluetooth Classic or BLE? The model number decides whether a browser can reach it.
- Does the accountant want a specific CSV/XLSX column order or a BIR-ready sales book? The export schema should match their worksheet, not a generic guess.

### 8.3 What is verified, inferred or open

**Verified (primary source read):**

- The Invoice is the primary BIR document; the Official Receipt/Payment Receipt/Acknowledgement Receipt is supplementary (RR 7-2024; RMC 77-2024).
- VAT sellers invoice every sale; non-VAT sellers invoice at the `₱500` threshold, on buyer request, or for the aggregate day's sub-threshold sales (RR 7-2024 Sec. 6(A); RMC 77-2024 Q2/Q3).
- Micro means gross sales below `₱3,000,000`; micro taxpayers are exempt from the **mandatory e-invoice** requirement (RR 8-2024; RR 11-2025; RMC 98-2026).
- Manual invoices need an ATP; CRM/POS invoices need a PTU/MIN; CAS invoices need an AC/ACCN; system-generated serials are at least six digits; reprints say `REPRINT` (RR 7-2024 Sec. 6(B), Sec. 7; RMO 24-2023; RMC 5-2021).
- Records are retained five years; a pending protest/refund can extend it (RR 7-2024 Sec. 4; RA 11976).
- Web Bluetooth is BLE-only and unsupported in iOS Safari/Firefox; `window.print()` opens the print dialog; `navigator.share()` can share files with limitations (MDN; Can I use).
- Vercel Functions have a 250 MB bundle limit and a 4.5 MB default request/response limit; streamed responses are exempt (Vercel).
- Supabase Storage private buckets use signed URLs and RLS; no built-in malware scanning is documented (Supabase docs/SECURITY.md).
- CSV is RFC 4180; Excel needs a BOM or an import flow for UTF-8; formula injection is a real risk (RFC 4180; Microsoft; OWASP).

**Inferred (reasonable, not proven for this stall):**

- The first useful document is the stock slip, not a POS receipt; the current ledger cannot produce a sales receipt without a sales module.
- Browser print + an OS driver is the most reliable counter path; Android RawBT/Raw Print is the pragmatic Bluetooth bridge; iOS should use AirPrint/PDF.
- Disjoint number blocks of ~200 per device are the simplest safe offline model for a 1–3 device stall.
- A 20k-row synchronous import limit and direct-to-Storage upload fit the stall's data volume and Vercel's limits.
- React-PDF is a better phase-2 server PDF choice than Playwright because the bundle/cold-start cost is lower.
- A 12-month customer-data retention (after the last transaction) is a reasonable default, subject to the owner's privacy policy.

**Hypothesis (test with the owner/hardware):**

- "Receipt printing" means a stock slip, not a customer sale.
- The stall is a micro taxpayer and is not currently issuing BIR invoices.
- The counter printer is 80 mm; the phone is Android; there are one or two issuing devices.
- The owner wants a paper trail more than a customer-facing receipt.

**Open (needs the RDO, accountant or a hardware test):**

- The stall's BIR registration, tax type (`EXEMPT` vs SSPT), and whether it is a BMBE.
- Whether the RDO wants the "not valid for claim of input tax" phrase on the non-VAT invoice layout.
- The exact printer model and whether it is BLE or Bluetooth Classic.
- The accountant's preferred CSV/XLSX columns and sales-book format.

### 8.4 Sources

**Philippine law and BIR (primary):**

1. RA 11976, Ease of Paying Taxes Act — <https://lawphil.net/statutes/repacts/ra2024/ra_11976_2024.html>
2. RR 7-2024, registration and invoicing — <https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.7-%202024.pdf>
3. RR 11-2024, transitory provisions — <https://bir-cdn.bir.gov.ph/BIR/pdf/RR%2011-2024.pdf>
4. RMC 77-2024, invoicing FAQ — <https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2077-2024.pdf>; digest — <https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2077-2024%20Digest.pdf>
5. RMC 77-2024 sample invoice layouts — <https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2077-2024%20Annex%20A1-B6.pdf>
6. RR 8-2024, taxpayer classification — <https://bir-cdn.bir.gov.ph/BIR/pdf/RR%208-2024.pdf>
7. RR 11-2025, electronic invoicing — <https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.%2011-2025.pdf>
8. RMC 98-2026, electronic invoicing guidelines — <https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2098-2026%20redacted.pdf>
9. RR 6-2026, CWT invoice item — <https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.%206-2026.pdf>
10. RMC 112-2026, CWT transition — <https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%20112-2026_redacted.pdf>; non-VAT sample — <https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%20112-2026%20ANNEX-B2.pdf>
11. RMO 24-2023, CRM/POS accreditation — <https://bir-cdn.bir.gov.ph/local/pdf/RMO%20No.%2024-2023.pdf>; digest — <https://bir-cdn.bir.gov.ph/local/pdf/RMO%20No.%2024-2023%20Digest%20FINAL.pdf>
12. RMC 5-2021, CAS/CBA registration — <https://bir-cdn.bir.gov.ph/local/pdf/RMC%20No.%205-2021.pdf>
13. RR 6-2022, removal of the five-year validity phrase — <https://bir-cdn.bir.gov.ph/local/pdf/RR%206-2022_copy.pdf>
14. BIR Form 1906 (Oct 2025), Application for Authority to Print Invoices — <https://bir-cdn.bir.gov.ph/BIR/pdf/1906%20October%202025%20ENCS%20Final.pdf>
15. BIR Citizen's Charter 2026 — <https://bir-cdn.bir.gov.ph/BIR/pdf/BIR%20Citizen's%20Charter%20(2026%20Edition)%20final.pdf>
16. RMC 7-2014, marginal income earners — <https://bir-cdn.bir.gov.ph/BIR/pdf/82435RMC%207-2014.pdf>
17. Data Privacy Act and IRR — <https://privacy.gov.ph/implementing-rules-regulations-data-privacy-act-2012>; NPC — <https://privacy.gov.ph/>

**Printing and browser:**

18. MDN, `window.print()` — <https://developer.mozilla.org/en-US/docs/Web/API/Window/print>
19. MDN, `@page` — <https://developer.mozilla.org/en-US/docs/Web/CSS/@page>
20. MDN, `navigator.share()` — <https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share>
21. MDN, Web Bluetooth API — <https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API>
22. Can I use, Web Bluetooth — <https://caniuse.com/web-bluetooth>
23. Epson TM-T20III technical reference (print widths) — <https://files.support.epson.com/pdf/pos/bulk/tm-t20iii_trg_en_revE.pdf>
24. Epson TM-m30III technical reference — <https://files.support.epson.com/pdf/pos/bulk/tm-m30iii_trg_en_revb.pdf>
25. Citizen CT-S310II specifications (58 mm/48 mm, 80 mm/72 mm) — <https://www.goodson.com.au/product/citizen-ct-s310-ii-thermal-pos-printer-series-cts310ii-63>
26. RawBT — <https://rawbt.ru/>; RawBT intents — <https://rawbt.ru/intents.html>
27. Raw Print integration guide (`rawbt:`/`rawprint:` schemes) — <https://rawprint.pro/blog/ionic-cordova-thermal-printing>

**PDF, spreadsheet and data:**

28. pdf-lib (MIT) — <https://github.com/Hopding/pdf-lib>
29. React-PDF (MIT) — <https://github.com/diegomura/react-pdf>
30. ExcelJS (MIT) — <https://github.com/exceljs/exceljs>
31. Vercel Functions limits — <https://vercel.com/docs/functions/limitations>
32. Next.js route handlers and streaming — <https://nextjs.org/docs/app/building-your-application/routing/route-handlers>
33. RFC 4180, CSV — <https://www.rfc-editor.org/rfc/rfc4180.html>
34. OWASP CSV Injection — <https://owasp.org/www-community/attacks/CSV_Injection>
35. Microsoft, opening UTF-8 CSV in Excel — <https://support.microsoft.com/en-us/excel/opening-csv-utf-8-files-correctly-in-excel>

**Supabase:**

36. Storage access control — <https://supabase.com/docs/guides/storage/security/access-control>
37. Storage upload limits — <https://supabase.com/docs/guides/storage/uploads/file-limits>
38. Creating buckets — <https://supabase.com/docs/guides/storage/buckets/creating-buckets>
39. Serving downloads and signed URLs — <https://supabase.com/docs/guides/storage/serving/downloads>
40. Supabase Storage security policy — <https://github.com/supabase/storage/blob/master/SECURITY.md>

**Repository context (read-only):**

41. `supabase/migrations/0001_initial.sql` — ledger, lots, RLS, append-only trigger.
42. `apps/web/lib/offline/db.ts`, `outbox.ts`, `queue.ts` — Dexie/outbox pattern.
43. `apps/web/lib/http/schemas.ts`, `session.ts` — permissions and auth.
44. `docs/architecture.md`, `docs/deployment.md`, `docs/brand-brief.md`.

---

## 9. Owner decisions and recommended defaults

| #     | Decision                                                                   | Why it matters                                                                                                                                                                            | Recommended default                                                                                                                                                                                                                                     |
| ----- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1** | **Sales module now, or stock slips only?**                                 | A sales receipt needs price, payment, discount, customer and tax; the ledger has none of these. Building a fake receipt on an issue movement would corrupt the meaning of the ledger.     | **Stock slips only for now.** Ship GRN, issue, waste and adjustment slips; add a sales module only when the owner needs customer sales, credit or a BIR invoice.                                                                                        |
| **2** | **What is the stall's BIR status, and should the app issue BIR invoices?** | Printing "Invoice" without registration/authority is the biggest legal risk. A micro taxpayer is exempt from mandatory e-invoicing but still needs registered invoices if it issues them. | **Internal documents only until the owner produces the COR/tax type and an ATP or PTU/AC.** If BIR invoicing is wanted, start with ATP-printed manual invoices and let the app print the supplementary acknowledgement, not a system-generated invoice. |
| **3** | **Which printer and phone?**                                               | The print path decides the UX and the support burden. 80 mm thermal + Android is the realistic combination; iOS Bluetooth is not a browser capability.                                    | **80 mm thermal at the counter via the OS driver + browser print; Android phone via RawBT/Raw Print for Bluetooth; A4 for the accountant.** Do not promise iOS Bluetooth; use AirPrint or PDF share.                                                    |
| **4** | **Numbering and offline blocks.**                                          | Printed numbers cannot be renumbered. Per-org/per-type series and disjoint blocks are the only safe offline model.                                                                        | **One continuous series per org/doc type, never reset, 6 digits; blocks of 200 per device; block issuance when a device runs out offline; no provisional official numbers.**                                                                            |
| **5** | **Customer data.**                                                         | Names/phones trigger the Data Privacy Act; they are not needed for a stock slip.                                                                                                          | **Off by default.** Optional name/phone only for credit/delivery, with a short privacy notice, role-restricted access and a proposed 12-month retention after the last transaction (or longer for a legal claim).                                       |
| **6** | **Retention and deletion.**                                                | BIR requires five years; deleting an issued document or its attachment destroys the audit trail.                                                                                          | **Five years minimum; void/soft-delete only; no hard delete of issued documents or attachments; export a backup before any purge.**                                                                                                                     |
| **7** | **Import scope.**                                                          | Importing the wrong entities or guessing precision corrupts the ledger.                                                                                                                   | **Products, suppliers, opening stock/lots and movements only.** Opening stock is a `receive` with reason "Opening balance"; movements are imported in `occurred_at` order with a ledger simulation; no customers/sales until phase 3.                   |
| **8** | **Attachments and "documents".**                                           | A full DMS is a different product; unscanned uploads are a security cost.                                                                                                                 | **Photos and PDFs only, 5 MB, private bucket, signed URLs; no OCR/e-signature/workflow; add malware scanning before accepting files from outside the organisation.**                                                                                    |

**If the owner answers only one question, answer #2.** The BIR status determines whether the first printed slip is a harmless internal record or an unauthorised tax document. Everything else can be changed later; a bad invoice cannot be un-printed.
