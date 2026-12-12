import { AppError } from "@vis/db";
import type { ZodError } from "zod";

/**
 * Contract error envelope: { error: { code, message, details? } }.
 */
export function errorResponse(
  code: string,
  message: string,
  status: number,
  details?: unknown,
): Response {
  return Response.json(
    { error: { code, message, ...(details === undefined ? {} : { details }) } },
    { status },
  );
}

export function validationError(error: ZodError): Response {
  return errorResponse("invalid_input", "Invalid input", 400, {
    issues: error.issues.map((issue) => ({
      path: issue.path.map(String),
      code: issue.code,
      message: issue.message,
    })),
  });
}

export function unauthorizedError(message = "A valid session is required"): Response {
  return errorResponse("unauthorized", message, 401);
}

/**
 * Maps a thrown AppError to the contract envelope. Anything else is a server error
 * and its message is never leaked to the client.
 */
export function jsonError(error: unknown): Response {
  if (error instanceof AppError) {
    return errorResponse(error.code, error.message, error.status, error.details);
  }
  console.error("Unhandled API error", error);
  return errorResponse("server_error", "Something went wrong", 500);
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
