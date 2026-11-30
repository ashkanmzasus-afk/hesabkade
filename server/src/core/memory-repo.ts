import { Op, OpResult, Repo, Stored } from './types';
/** پیاده‌سازی حافظه‌ای برای آزمون؛ هر شرکت یک نمونه جدا. */
export class MemoryRepo implements Repo {
  ents = new Map<string, Stored>(); ops = new Map<string, OpResult>(); conflicts: any[] = []; seq = 0;
  async transaction<T>(fn: () => Promise<T>) { return fn(); }
  async getOp(id: string) { return this.ops.get(id); }
  async saveOp(op: Op, r: OpResult) { this.ops.set(op.op_id, r); }
  async getEntity(e: string, id: string) { return this.ents.get(e + '/' + id); }
  async putEntity(e: Omit<Stored, 'seq'>) { const s = ++this.seq; this.ents.set(e.entity + '/' + e.entity_id, { ...e, seq: s }); return s; }
  async findJournalByKey(k: string) { return [...this.ents.values()].find(x => x.entity === 'journals' && !x.deleted && x.data?.key === k); }
  async saveConflict(op: Op, server: Stored | undefined, reason: string) { this.conflicts.push({ op, server, reason }); }
  async changesSince(seq: number, limit: number) { return [...this.ents.values()].filter(x => x.seq > seq).sort((a, b) => a.seq - b.seq).slice(0, limit); }
}
