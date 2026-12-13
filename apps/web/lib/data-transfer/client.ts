import type { ImportApplyResponse, ImportKind, ImportPreviewResponse } from "./types";

/**
 * Feature-local client. The shared `lib/client/api.ts` is owned by the app
 * shell workstream, so data transfer keeps its own typed calls and error shape.
 */

export class DataTransferError extends Error {
  readonly status: number;
  readonly details: ImportPreviewResponse | null;

  constructor(message: string, status: number, details: ImportPreviewResponse | null = null) {
    super(message);
    this.name = "DataTransferError";
    this.status = status;
    this.details = details;
  }
}

interface ErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    details?: ImportPreviewResponse;
  };
}

async function readJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }
  if (!response.ok) {
    const envelope = (body ?? {}) as ErrorEnvelope;
    throw new DataTransferError(
      envelope.error?.message ?? `Request failed (${response.status})`,
      response.status,
      envelope.error?.details ?? null,
    );
  }
  return body as T;
}

function previewBody(body: {
  kind: ImportKind;
  csv: string;
  fileName?: string;
  mapping?: Record<string, string>;
}) {
  return {
    kind: body.kind,
    csv: body.csv,
    ...(body.fileName ? { fileName: body.fileName } : {}),
    ...(body.mapping ? { mapping: body.mapping } : {}),
  };
}

export async function previewImport(body: {
  kind: ImportKind;
  csv: string;
  fileName?: string;
  mapping?: Record<string, string>;
}): Promise<ImportPreviewResponse> {
  const response = await fetch("/api/imports/preview", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(previewBody(body)),
  });
  return readJson<ImportPreviewResponse>(response);
}

export async function applyImport(body: {
  kind: ImportKind;
  csv: string;
  fileName?: string;
  mapping?: Record<string, string>;
  idempotencyKey: string;
}): Promise<ImportApplyResponse> {
  const response = await fetch("/api/imports/apply", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      ...previewBody(body),
      idempotencyKey: body.idempotencyKey,
    }),
  });
  return readJson<ImportApplyResponse>(response);
}
