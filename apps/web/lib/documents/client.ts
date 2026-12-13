// Same-origin client for the documents API. Kept separate from
// `lib/client/api.ts` so the document feature owns its own contract types.
//
// Document listing and issuance are online-only in this slice. Offline number
// blocks are a phase-2 follow-up; this module must never mint a number locally.

import type {
  DocumentResponse,
  DocumentStatus,
  DocumentsListResponse,
  DocumentType,
  IssueDocumentResponse,
  PaperFormat,
  ReprintResponse,
} from "./types";

export class DocumentClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "DocumentClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string; details?: unknown };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
      cache: "no-store",
    });
  } catch {
    throw new DocumentClientError(0, "network_error", "No connection to the local server.");
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const envelope = (body ?? {}) as ErrorEnvelope;
    throw new DocumentClientError(
      response.status,
      envelope.error?.code ?? `http_${response.status}`,
      envelope.error?.message ?? `The server answered ${response.status}.`,
      envelope.error?.details,
    );
  }

  return body as T;
}

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export interface DocumentListParams {
  page?: number;
  pageSize?: number;
  movementId?: string;
  type?: DocumentType | "all";
  status?: DocumentStatus | "all";
}

export const documentsApi = {
  list: (params: DocumentListParams = {}) =>
    request<DocumentsListResponse>(
      `/api/documents${query({
        page: params.page,
        pageSize: params.pageSize,
        movementId: params.movementId,
        type: params.type === "all" ? undefined : params.type,
        status: params.status === "all" ? undefined : params.status,
      })}`,
    ),

  get: (id: string) => request<DocumentResponse>(`/api/documents/${encodeURIComponent(id)}`),

  issue: (movementId: string) =>
    request<IssueDocumentResponse>("/api/documents", {
      method: "POST",
      body: JSON.stringify({ movementId }),
    }),

  void: (id: string, reason: string) =>
    request<DocumentResponse>(`/api/documents/${encodeURIComponent(id)}/void`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  reprint: (id: string) =>
    request<ReprintResponse>(`/api/documents/${encodeURIComponent(id)}/reprint`, {
      method: "POST",
      body: JSON.stringify({}),
    }),

  /** Best-effort audit event; a viewer without record_movements may be refused. */
  recordPrint: (id: string, format: PaperFormat) =>
    request<{ ok: true }>(`/api/documents/${encodeURIComponent(id)}/print`, {
      method: "POST",
      body: JSON.stringify({ format }),
    }),
};

export function describeDocumentError(error: unknown): string {
  if (error instanceof DocumentClientError) {
    if (error.status === 401) return "Your session expired. Log in again.";
    return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong.";
}
