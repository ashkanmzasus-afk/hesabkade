"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SyncEngine = exports.ENTITIES = void 0;
const auth_1 = require("./auth");
exports.ENTITIES = ['products', 'parties', 'invoices', 'payments', 'cheques', 'orders', 'proformas', 'transfers', 'warehouses', 'accounts', 'journals', 'settings'];
function validate(op) {
    if (!op.op_id || !op.entity_id)
        return 'شناسه ناقص است';
    if (!exports.ENTITIES.includes(op.entity))
        return 'موجودیت ناشناخته';
    if (op.op === 'delete')
        return op.entity === 'journals' ? 'سند حسابداری حذف نمی‌شود؛ با سند معکوس یا ابطال اصلاح کنید' : null;
    let d;
    try {
        d = JSON.parse(op.payload || '');
    }
    catch {
        return 'payload نامعتبر';
    }
    if (!d || typeof d !== 'object')
        return 'payload نامعتبر';
    if (op.entity === 'journals') {
        const L = d.lines;
        if (!Array.isArray(L) || L.length < 2)
            return 'سند باید حداقل دو سطر داشته باشد';
        let dd = 0, cc = 0;
        for (const l of L) {
            if (!Number.isInteger(l.debit) || !Number.isInteger(l.credit) || l.debit < 0 || l.credit < 0 || (l.debit > 0 && l.credit > 0))
                return 'مبلغ سطر نامعتبر';
            dd += l.debit;
            cc += l.credit;
        }
        if (dd !== cc || dd === 0)
            return 'سند متوازن نیست';
    }
    if (op.entity === 'invoices' && !['buy', 'sell'].includes(d.type))
        return 'نوع فاکتور نامعتبر';
    return null;
}
class SyncEngine {
    constructor(repo) {
        this.repo = repo;
    }
    async push(ops, role) {
        const out = [];
        for (const op of ops)
            out.push(await this.repo.transaction(() => this.apply(op, role)));
        return out;
    }
    async finish(op, r) { await this.repo.saveOp(op, r); return r; }
    async apply(op, role) {
        const prev = await this.repo.getOp(op.op_id);
        if (prev)
            return prev; // ارسال تکراری: همان نتیجه قبلی، بدون اثر جدید
        if (!(0, auth_1.canWrite)(role, op.entity))
            return this.finish(op, { op_id: op.op_id, status: 'rejected', reason: 'دسترسی نوشتن ندارید' });
        const bad = validate(op);
        if (bad)
            return this.finish(op, { op_id: op.op_id, status: 'rejected', reason: bad });
        const cur = await this.repo.getEntity(op.entity, op.entity_id);
        const curVer = cur ? cur.version : 0;
        const conflict = async (reason) => { await this.repo.saveConflict(op, cur, reason); return this.finish(op, { op_id: op.op_id, status: 'conflict', version: curVer, reason }); };
        if ((op.base_version ?? 0) !== curVer)
            return conflict('نسخه پایه با نسخه سرور فرق دارد؛ نیاز به بازبینی'); // هرگز Last-Write-Wins
        if (op.op === 'delete') {
            if (!cur || cur.deleted)
                return this.finish(op, { op_id: op.op_id, status: 'applied', version: curVer });
            const seq = await this.repo.putEntity({ entity: op.entity, entity_id: op.entity_id, version: curVer + 1, data: null, deleted: true });
            return this.finish(op, { op_id: op.op_id, status: 'applied', version: curVer + 1, seq });
        }
        const d = JSON.parse(op.payload);
        if (op.entity === 'journals' && d.key) { // هر عملیات مالی فقط یک سند خودکار
            const dup = await this.repo.findJournalByKey(d.key);
            if (dup && dup.entity_id !== op.entity_id && !dup.deleted)
                return conflict('سند خودکار دیگری با همین منشأ وجود دارد');
        }
        const seq = await this.repo.putEntity({ entity: op.entity, entity_id: op.entity_id, version: curVer + 1, data: d, deleted: false });
        return this.finish(op, { op_id: op.op_id, status: 'applied', version: curVer + 1, seq });
    }
    async pull(since, limit = 500) {
        const changes = await this.repo.changesSince(since, Math.min(limit, 1000));
        return { changes, next: changes.length ? changes[changes.length - 1].seq : since };
    }
}
exports.SyncEngine = SyncEngine;
