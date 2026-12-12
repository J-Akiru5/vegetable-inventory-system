import { z } from "zod";

export const unitSchema = z.enum(["kg", "g", "piece", "crate", "bunch"]);

export const movementTypeSchema = z.enum(["receive", "issue", "waste", "adjust", "return"]);

export const stockStatusSchema = z.enum(["all", "ok", "low", "out"]);

export const loginSchema = z.object({
  pin: z.string().min(1, "PIN is required"),
});

export const productCreateSchema = z.object({
  sku: z.string().trim().min(1, "SKU is required"),
  barcode: z.string().trim().max(32).optional(),
  name: z.string().trim().min(1, "Name is required"),
  category: z.string().trim().min(1, "Category is required"),
  unit: unitSchema,
  reorderPointMilli: z.number().int().nonnegative().optional(),
  shelfLifeDays: z.number().int().nonnegative().optional(),
  defaultCostCentavos: z.number().int().nonnegative().optional(),
});

export const productPatchSchema = productCreateSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const supplierCreateSchema = z.object({
  name: z.string().trim().min(1, "Supplier name is required"),
  contactName: z.string().optional(),
  phone: z.string().optional(),
  notes: z.string().optional(),
});

export const lotRefSchema = z.object({
  lotCode: z.string().trim().min(1, "Lot code is required"),
  supplierId: z.string().trim().min(1).optional(),
  expiresAt: z.iso.datetime().optional(),
});

export const movementInputSchema = z
  .object({
    type: movementTypeSchema,
    productId: z.string().trim().min(1, "Product is required"),
    lotId: z.string().trim().min(1).optional(),
    lot: lotRefSchema.optional(),
    quantityMilli: z.number().int().positive("quantityMilli must be a positive integer"),
    direction: z.enum(["in", "out"]).optional(),
    unitCostCentavos: z.number().int().nonnegative().optional(),
    reason: z.string().trim().min(1).optional(),
    note: z.string().optional(),
    reference: z.string().optional(),
    occurredAt: z.iso.datetime().optional(),
    idempotencyKey: z.string().trim().min(1, "idempotencyKey is required"),
  })
  .superRefine((value, ctx) => {
    if (value.type === "receive") {
      if (!value.lotId && !value.lot) {
        ctx.addIssue({
          code: "custom",
          path: ["lot"],
          message: "A lot or lotId is required for receive",
        });
      }
      if (value.unitCostCentavos === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["unitCostCentavos"],
          message: "unitCostCentavos is required for receive",
        });
      }
    }
    if (value.type === "return" && !value.lotId && !value.lot) {
      ctx.addIssue({
        code: "custom",
        path: ["lot"],
        message: "A lot or lotId is required for return",
      });
    }
    if ((value.type === "waste" || value.type === "adjust") && !value.reason) {
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: "A reason is required for waste and adjust",
      });
    }
    if (value.direction !== undefined && value.type !== "adjust") {
      ctx.addIssue({
        code: "custom",
        path: ["direction"],
        message: "direction is only valid for adjust",
      });
    }
    if (
      value.unitCostCentavos !== undefined &&
      value.type !== "receive" &&
      !(value.type === "adjust" && value.direction === "in")
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["unitCostCentavos"],
        message: "unitCostCentavos is only valid for receive or an inbound adjust",
      });
    }
  });

export const syncBodySchema = z.object({
  movements: z.array(z.unknown()).max(50, "A sync batch carries at most 50 movements"),
});

export const settingsPutSchema = z.object({
  settings: z.record(z.string(), z.string()),
});

export const SETTINGS_KEYS = new Set([
  "storeName",
  "currency",
  "lowStockDefaultMilli",
  "expiryWarningDays",
]);
