import { IMPORT_KINDS } from "@vis/db";
import { z } from "zod";

const kindSchema = z.enum(IMPORT_KINDS);

/**
 * The mapping is canonical column -> source header. It lets a translated
 * workbook keep its own labels without renaming files.
 */
export const importPreviewSchema = z.object({
  kind: kindSchema,
  csv: z.string().min(1, "The file is empty").max(12_000_000),
  fileName: z.string().trim().max(200).optional(),
  mapping: z.record(z.string().trim().min(1).max(80), z.string().trim().min(1).max(80)).optional(),
});

export const importApplySchema = importPreviewSchema.extend({
  idempotencyKey: z.string().trim().min(1, "idempotencyKey is required").max(200),
});

export const exportFormatSchema = z.enum(["csv", "xlsx"]);
