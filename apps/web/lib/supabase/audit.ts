import { writeAudit } from "@vis/db";

export interface AuditInput {
  orgId?: string | null;
  actorId?: string | null;
  actor: string;
  action: string;
  entity: string;
  entityId?: string | null;
  detail?: unknown;
}

/**
 * Audit writes must not turn a successful auth or membership operation into a
 * failure. The repository call is still awaited and failures are logged.
 */
export async function audit(input: AuditInput): Promise<void> {
  try {
    await writeAudit(input);
  } catch (error) {
    console.error("Audit write failed", { action: input.action, error });
  }
}
