// Dexie schema for the offline layer. Imported only from client code paths;
// `getDb()` is called inside effects so nothing touches IndexedDB during SSR.

import Dexie, { type Table } from "dexie";
import type { CatalogSnapshot, MovementInput } from "@/lib/client/types";

export type OutboxStatus = "queued" | "conflict" | "error";

export interface ApiCacheRow {
  key: string;
  data: unknown;
  updatedAt: number;
}

export interface CatalogRow {
  key: string;
  snapshot: CatalogSnapshot;
  updatedAt: number;
}

export interface OutboxRow {
  id?: number;
  idempotencyKey: string;
  payload: MovementInput;
  status: OutboxStatus;
  attempts: number;
  createdAt: number;
  updatedAt: number;
  message?: string;
  productName?: string;
}

export interface MetaRow {
  key: string;
  value: string | number;
}

class VisDatabase extends Dexie {
  apiCache!: Table<ApiCacheRow, string>;
  catalog!: Table<CatalogRow, string>;
  outbox!: Table<OutboxRow, number>;
  meta!: Table<MetaRow, string>;

  constructor() {
    super("vis-offline");
    this.version(1).stores({
      apiCache: "key, updatedAt",
      catalog: "key",
      outbox: "++id, &idempotencyKey, status, createdAt",
      meta: "key",
    });
  }
}

let instance: VisDatabase | null = null;

export function getDb(): VisDatabase {
  if (!instance) instance = new VisDatabase();
  return instance;
}

export type { VisDatabase };
