import { translate } from "../i18n";
import { type AssistantAction, describeAssistantAction } from "./actions";
import { type AssistantLocale, money, qty as rawQty, type StallContext } from "./context";

function listLow(context: StallContext, locale: AssistantLocale): string {
  const qty = (milli: number, unit: string) => rawQty(milli, unit, locale);
  if (context.lowStock.length === 0) {
    return locale === "tl"
      ? "Wala sa mga produkto ang mababa o ubos ang stock. Nasa reorder point pa ang lahat."
      : locale === "hil"
        ? "Wala sang produkto nga kubos ukon wala na ang stock. Labaw pa sa reorder point ang tanan."
        : "No product is low or out of stock. Everything is above its reorder point.";
  }
  const lines = context.lowStock.map(
    (product) =>
      `• ${product.name} (${product.sku}) — ${qty(product.stockMilli, product.unit)}; reorder at ${qty(
        product.reorderPointMilli,
        product.unit,
      )}`,
  );
  const intro =
    locale === "tl"
      ? `${context.lowStock.length} produkto ang kailangang bilhin:`
      : locale === "hil"
        ? `${context.lowStock.length} ka produkto ang kinahanglan baklon:`
        : `${context.lowStock.length} product${context.lowStock.length === 1 ? "" : "s"} need replenishing:`;
  const action =
    locale === "tl"
      ? "Buksan ang Reorder para sa suhestiyong dami at supplier."
      : locale === "hil"
        ? "Buksa ang Reorder para sa suhestyon nga kadamo kag supplier."
        : "Open Reorder for suggested quantities and the latest supplier.";
  return `${intro}\n${lines.join("\n")}\n\n${action}`;
}

function listExpiring(context: StallContext, locale: AssistantLocale): string {
  const qty = (milli: number, unit: string) => rawQty(milli, unit, locale);
  if (context.expiring.length === 0) {
    return locale === "tl"
      ? "Walang lot na malapit nang masira sa loob ng warning window."
      : locale === "hil"
        ? "Wala sang lot nga malapit na malapa sa sulod sang warning window."
        : "No lot is inside the expiry warning window.";
  }
  const lines = context.expiring.map(
    (lot) =>
      `• ${lot.lotCode}${lot.supplierName ? ` — ${lot.supplierName}` : ""} — ${qty(
        lot.stockMilli,
        "units",
      )}, expires ${lot.expiresAt?.slice(0, 10) ?? "no date"}`,
  );
  const intro =
    locale === "tl"
      ? `${context.expiring.length} lot ang malapit nang masira:`
      : locale === "hil"
        ? `${context.expiring.length} ka lot ang malapit na malapa:`
        : `${context.expiring.length} lot${context.expiring.length === 1 ? "" : "s"} expire soon:`;
  const action =
    locale === "tl"
      ? "Unahin ang mga ito sa pagbenta o gumawa ng waste record kung sira na."
      : locale === "hil"
        ? "Unaha ini sa pagbaligya ukon maghimo sang waste record kon guba na."
        : "Sell these first, or record waste once they are no longer usable.";
  return `${intro}\n${lines.join("\n")}\n\n${action}`;
}

function wasteAnswer(context: StallContext, locale: AssistantLocale): string {
  const qty = (milli: number, unit: string) => rawQty(milli, unit, locale);
  const total = context.wasteByReason.reduce((sum, row) => sum + row.valueCentavos, 0);
  const lines = context.wasteByReason.map(
    (row) =>
      `• ${row.reason}: ${qty(row.quantityMilli, "units")} — ${money(
        row.valueCentavos,
        context.currency,
      )}`,
  );
  const intro =
    locale === "tl"
      ? `Ang waste sa huling 7 araw ay ${money(total, context.currency)}.`
      : locale === "hil"
        ? `Ang waste sa katapusan nga 7 ka adlaw amo ang ${money(total, context.currency)}.`
        : `Waste over the last 7 days is ${money(total, context.currency)}.`;
  return lines.length > 0 ? `${intro}\n${lines.join("\n")}` : intro;
}

function valueAnswer(context: StallContext, locale: AssistantLocale): string {
  const top = context.categories
    .slice(0, 3)
    .map((row) => `• ${row.category}: ${money(row.valueCentavos, context.currency)}`)
    .join("\n");
  const intro =
    locale === "tl"
      ? `Ang halaga ng imbentaryo ay ${money(
          context.kpis.inventoryValueCentavos,
          context.currency,
        )}, na may ${context.kpis.lowStockCount} produktong mababa ang stock at ${context.kpis.expiringCount} lot na malapit nang masira.`
      : locale === "hil"
        ? `Ang halaga sang imbentaryo amo ang ${money(
            context.kpis.inventoryValueCentavos,
            context.currency,
          )}, nga may ${context.kpis.lowStockCount} ka produkto nga kubos ang stock kag ${context.kpis.expiringCount} ka lot nga malapit na malapa.`
        : `Inventory is worth ${money(
            context.kpis.inventoryValueCentavos,
            context.currency,
          )}, with ${context.kpis.lowStockCount} low/out products and ${context.kpis.expiringCount} lots expiring soon.`;
  return top ? `${intro}\n${top}` : intro;
}

function movementAnswer(context: StallContext, locale: AssistantLocale): string {
  const qty = (milli: number, unit: string) => rawQty(milli, unit, locale);
  const lines = context.recentMovements
    .slice(0, 5)
    .map(
      (movement) =>
        `• ${movement.occurredAt.slice(0, 10)} — ${movement.type} ${movement.productName} ${qty(
          Math.abs(movement.quantityMilli),
          "units",
        )}`,
    )
    .join("\n");
  const intro =
    locale === "tl"
      ? `${context.kpis.movementCount7d} movement ang naitala sa huling 7 araw.`
      : locale === "hil"
        ? `${context.kpis.movementCount7d} ka movement ang naitala sa katapusan nga 7 ka adlaw.`
        : `${context.kpis.movementCount7d} movements were recorded in the last 7 days.`;
  return lines ? `${intro}\n${lines}` : intro;
}

function productAnswer(
  context: StallContext,
  locale: AssistantLocale,
  query: string,
): string | null {
  const qty = (milli: number, unit: string) => rawQty(milli, unit, locale);
  const match = context.products.find(
    (product) =>
      query.includes(product.name.toLowerCase()) || query.includes(product.sku.toLowerCase()),
  );
  if (!match) return null;
  return locale === "tl"
    ? `${match.name} (${match.sku}) ay may ${qty(
        match.stockMilli,
        match.unit,
      )} na stock; status ${match.status}.`
    : locale === "hil"
      ? `${match.name} (${match.sku}) may ${qty(
          match.stockMilli,
          match.unit,
        )} nga stock; status ${match.status}.`
      : `${match.name} (${match.sku}) has ${qty(match.stockMilli, match.unit)} on hand; status ${match.status}.`;
}

function summary(context: StallContext, locale: AssistantLocale): string {
  const base = valueAnswer(context, locale);
  if (context.lowStock.length > 0) return `${base}\n\n${listLow(context, locale)}`;
  if (context.expiring.length > 0) return `${base}\n\n${listExpiring(context, locale)}`;
  return base;
}

/**
 * Short acknowledgement for a deterministic navigation/highlight intent. The
 * client executes the same whitelisted action, so this only explains it.
 */
export function localActionReply(actions: AssistantAction[], locale: AssistantLocale): string {
  const action = actions[0];
  if (!action) return "";
  const description = describeAssistantAction(action);
  const label = description ? translate(locale, description.labelKey) : "";
  if (action.type === "navigate") {
    return locale === "tl"
      ? `Binubuksan ang ${label}.`
      : locale === "hil"
        ? `Ginabukas ang ${label}.`
        : `Opening ${label}.`;
  }
  return locale === "tl"
    ? `Itinuturo ko ang ${label} — tingnan ang naka-highlight na bahagi ng screen.`
    : locale === "hil"
      ? `Ginatumod ko ang ${label} — tan-awa ang naka-highlight nga bahin sang screen.`
      : `I'm pointing to ${label} — look for the highlighted control on the screen.`;
}

/**
 * Deterministic, data-grounded answers used when no provider key is configured
 * or every provider fails. This is intentionally honest about being local.
 */
export function localAnswer(
  context: StallContext,
  message: string,
  locale: AssistantLocale,
): string {
  const text = message.toLowerCase();
  const has = (...patterns: string[]) => patterns.some((pattern) => text.includes(pattern));

  const product = productAnswer(context, locale, text);
  if (product) return product;

  if (has("low", "reorder", "buy", "order", "replenish", "mababa", "bilhin", "kubos", "baklon")) {
    return listLow(context, locale);
  }
  const expiryWords = ["expir", "spoil", "waste", "throw", "sira", "lapa", "panis", "malapa"];
  if (has(...expiryWords)) {
    if (has("waste", "spoil", "sira", "panis", "guba")) {
      return `${wasteAnswer(context, locale)}\n\n${listExpiring(context, locale)}`;
    }
    return listExpiring(context, locale);
  }
  if (has("worth", "value", "cost", "halaga", "presyo", "bili", "kantidad")) {
    return valueAnswer(context, locale);
  }
  if (has("movement", "activity", "recent", "sales", "issue", "galaw", "baligya", "hulag")) {
    return movementAnswer(context, locale);
  }
  if (has("hello", "hi", "kumusta", "kamusta", "help", "tulong", "bulig")) {
    return locale === "tl"
      ? "Kumusta! Maaari akong tumulong sa stock, reorder, expiry, waste at halaga ng imbentaryo. Halimbawa: “Ano ang mababa ang stock?” o “Ano ang malapit nang masira?”"
      : locale === "hil"
        ? "Kamusta! Makabulig ako sa stock, reorder, expiry, waste kag halaga sang imbentaryo. Halimbawa: “Ano ang kubos ang stock?” ukon “Ano ang malapit na malapa?”"
        : "Hello. I can help with stock, reorder, expiry, waste and inventory value. Try “What is low on stock?” or “What expires soon?”";
  }
  return summary(context, locale);
}
