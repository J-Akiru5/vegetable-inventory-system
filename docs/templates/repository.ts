import { randomUUID } from "node:crypto";
import { AppError, getDb } from "./index";

export interface TemplateRow {
  id: string;
  name: string;
  createdAt: string;
}

export function listTemplateRows(): TemplateRow[] {
  const rows = getDb()
    .prepare("SELECT id, name, created_at FROM template ORDER BY name COLLATE NOCASE")
    .all() as Array<{ id: string; name: string; created_at: string }>;
  return rows.map((row) => ({ id: row.id, name: row.name, createdAt: row.created_at }));
}

export function createTemplateRow(name: string): TemplateRow {
  if (!name.trim()) throw new AppError("invalid_input", "Name is required");
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  getDb()
    .prepare("INSERT INTO template (id, name, created_at) VALUES (?, ?, ?)")
    .run(id, name.trim(), createdAt);
  return { id, name: name.trim(), createdAt };
}
