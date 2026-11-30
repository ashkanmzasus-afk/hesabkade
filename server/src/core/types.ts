export type Role = 'owner' | 'accountant' | 'warehouse' | 'sales' | 'viewer';
export interface Op { op_id: string; device_id: string; entity: string; entity_id: string; op: 'upsert' | 'delete'; base_version: number | null; payload: string | null; }
export interface Stored { entity: string; entity_id: string; version: number; data: any | null; deleted: boolean; seq: number; }
export interface OpResult { op_id: string; status: 'applied' | 'conflict' | 'rejected'; version?: number; seq?: number; reason?: string; }
/** همه متدها فقط در محدوده یک شرکت کار می‌کنند؛ جداسازی شرکت‌ها وظیفه پیاده‌سازی (company_id + RLS) است. */
export interface Repo {
  transaction<T>(fn: () => Promise<T>): Promise<T>;
  getOp(op_id: string): Promise<OpResult | undefined>;
  saveOp(op: Op, r: OpResult): Promise<void>;
  getEntity(entity: string, id: string): Promise<Stored | undefined>;
  putEntity(e: Omit<Stored, 'seq'>): Promise<number>;
  findJournalByKey(key: string): Promise<Stored | undefined>;
  saveConflict(op: Op, server: Stored | undefined, reason: string): Promise<void>;
  changesSince(seq: number, limit: number): Promise<Stored[]>;
}
