import { z } from "zod";

export const unitSchema = z.enum(["kg", "g", "piece", "crate", "bunch"]);

export const movementTypeSchema = z.enum(["receive", "issue", "waste", "adjust", "return"]);

export const stockStatusSchema = z.enum(["all", "ok", "low", "out"]);

export const emailSchema = z.email("A valid email address is required");

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must be at most 72 characters");

export const usernameSchema = z
  .string()
  .trim()
  .min(3)
  .max(32)
  .regex(/^[a-z0-9][a-z0-9._-]{2,31}$/i, "Use 3–32 letters, digits, dot, dash or underscore");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required").max(72),
  orgSlug: z.string().trim().max(48).optional(),
});

export const orgSwitchSchema = z.object({
  orgId: z.string().trim().min(1, "Organization is required"),
});

/**
 * Current-password verification is an app-level defense in depth. Supabase Auth
 * does not require it when a session already exists, so it stays optional here;
 * email changes require it in the route.
 */
export const profileSchema = z
  .object({
    currentPassword: z.string().min(1).max(72).optional(),
    newPassword: passwordSchema.optional(),
    name: z.string().trim().min(1).max(80).optional(),
    email: emailSchema.optional(),
  })
  .refine(
    (value) =>
      value.newPassword !== undefined || value.name !== undefined || value.email !== undefined,
    { message: "Provide a new password, name or email", path: ["newPassword"] },
  );

export const memberCreateSchema = z.object({
  username: usernameSchema,
  name: z.string().trim().min(1).max(80),
  email: emailSchema,
  password: passwordSchema,
  role: z.enum(["owner", "admin", "manager", "staff", "viewer"]),
});

export const memberRoleSchema = z.object({
  userId: z.string().trim().min(1),
  role: z.enum(["owner", "admin", "manager", "staff", "viewer"]),
});

export const permissionSchema = z.enum([
  "view_dashboard",
  "view_inventory",
  "view_movements",
  "view_reports",
  "record_movements",
  "manage_catalog",
  "manage_suppliers",
  "manage_settings",
  "manage_members",
  "manage_ai",
  "use_ai",
]);

export const memberPermissionSchema = z.object({
  userId: z.string().trim().min(1),
  permission: permissionSchema,
  state: z.enum(["default", "grant", "revoke"]),
});

export const memberPasswordResetSchema = z.object({
  userId: z.string().trim().min(1),
  password: passwordSchema,
});

export const orgCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  slug: z.string().trim().max(48).optional(),
  plan: z.enum(["stall", "market", "network"]).optional(),
});

export const orgPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  slug: z.string().trim().max(48).optional(),
  status: z.enum(["active", "suspended", "archived"]).optional(),
  plan: z.enum(["stall", "market", "network"]).optional(),
});

export const platformOrgPatchSchema = orgPatchSchema.extend({
  id: z.string().trim().min(1),
});

export const platformUserCreateSchema = z.object({
  username: usernameSchema,
  name: z.string().trim().min(1).max(80),
  email: emailSchema,
  password: passwordSchema,
  orgId: z.string().trim().optional(),
  role: z.enum(["owner", "admin", "manager", "staff", "viewer"]).optional(),
  platformAdmin: z.boolean().optional(),
});

export const platformMembershipSchema = z.object({
  userId: z.string().trim().min(1),
  orgId: z.string().trim().min(1),
  role: z.enum(["owner", "admin", "manager", "staff", "viewer"]),
});

export const platformUserPatchSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1).max(80).optional(),
  email: emailSchema.nullable().optional(),
  password: passwordSchema.optional(),
  isActive: z.boolean().optional(),
  platformAdmin: z.boolean().optional(),
});

const aiProviderKindSchema = z.enum([
  "openai",
  "openai-compatible",
  "gemini",
  "anthropic",
  "opencode-go",
]);

export const aiProviderSchema = z.object({
  id: z.string().trim().optional(),
  orgId: z.string().trim().nullable().optional(),
  provider: aiProviderKindSchema,
  label: z.string().trim().max(60).optional(),
  baseUrl: z.string().trim().max(300).optional().nullable(),
  model: z.string().trim().max(120).optional().nullable(),
  apiKeyEnv: z.string().trim().max(80).optional().nullable(),
  apiKey: z.string().trim().max(500).optional(),
  clearKey: z.boolean().optional(),
  enabled: z.boolean().optional(),
  priority: z.number().int().min(0).max(9999).optional(),
  params: z.record(z.string(), z.unknown()).optional(),
});

export const aiChatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(4000),
      }),
    )
    .min(1)
    .max(24),
  locale: z.enum(["en", "tl", "hil"]).optional(),
});

export const aiTestSchema = z.object({
  prompt: z.string().trim().min(1).max(1000).optional(),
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
    if (value.type === "adjust" && value.direction === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["direction"],
        message: "An adjust movement requires direction in or out",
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
