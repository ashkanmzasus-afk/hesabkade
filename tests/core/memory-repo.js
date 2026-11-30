"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MemoryRepo = void 0;
/** پیاده‌سازی حافظه‌ای برای آزمون؛ هر شرکت یک نمونه جدا. */
class MemoryRepo {
    constructor() {
        this.ents = new Map();
        this.ops = new Map();
        this.conflicts = [];
        this.seq = 0;
    }
    async transaction(fn) { return fn(); }
    async getOp(id) { return this.ops.get(id); }
    async saveOp(op, r) { this.ops.set(op.op_id, r); }
    async getEntity(e, id) { return this.ents.get(e + '/' + id); }
    async putEntity(e) { const s = ++this.seq; this.ents.set(e.entity + '/' + e.entity_id, { ...e, seq: s }); return s; }
    async findJournalByKey(k) { return [...this.ents.values()].find(x => x.entity === 'journals' && !x.deleted && x.data?.key === k); }
    async saveConflict(op, server, reason) { this.conflicts.push({ op, server, reason }); }
    async changesSince(seq, limit) { return [...this.ents.values()].filter(x => x.seq > seq).sort((a, b) => a.seq - b.seq).slice(0, limit); }
}
exports.MemoryRepo = MemoryRepo;
