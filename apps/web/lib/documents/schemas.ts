import { z } from "zod";

export const documentTypeSchema = z.enum(["grn", "issue", "waste", "adjust", "return"]);

export const documentStatusFilterSchema = z.enum(["issued", "void", "all"]);

export const paperFormatSchema = z.enum(["a4", "80mm"]);

export const issueDocumentSchema = z.object({
  movementId: z.string().trim().min(1, "movementId is required"),
});

export const voidDocumentSchema = z.object({
  reason: z.string().trim().min(1, "A void reason is required").max(500),
});
