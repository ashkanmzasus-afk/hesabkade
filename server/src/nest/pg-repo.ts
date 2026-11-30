import { PoolClient } from 'pg';
import { Op, OpResult, Repo, Stored } from '../core/types';
/** Repo روی PostgreSQL. هر درخواست یک تراکنش دارد و app.company_id برای RLS در آغاز آن تنظیم می‌شود. */
export class PgRepo implements Repo {
  private sp = 0;
  constructor(private c: PoolClient, private company: string, private user: string) {}
  static async begin(c: PoolClient, company: string) { await c.query('BEGIN'); await c.query("SELECT set_config('app.company_id',$1,true)", [company]); }
  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    const n = 'sp' + ++this.sp; await this.c.query('SAVEPOINT ' + n);
    try { const r = await fn(); await this.c.query('RELEASE SAVEPOINT ' + n); return r; } catch (e) { await this.c.query('ROLLBACK TO SAVEPOINT ' + n); throw e; }
  }
  async getOp(id: string) { const r = await this.c.query('SELECT op_id,status,result_version,seq,reason FROM sync_ops WHERE op_id=$1', [id]); const x = r.rows[0]; return x && { op_id: x.op_id, status: x.status, version: x.result_version ?? undefined, seq: x.seq ? +x.seq : undefined, reason: x.reason ?? undefined } as OpResult; }
  async saveOp(op: Op, r: OpResult) { await this.c.query('INSERT INTO sync_ops(op_id,company_id,user_id,device_id,entity,entity_id,op,base_version,status,result_version,seq,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)', [op.op_id, this.company, this.user, op.device_id, op.entity, op.entity_id, op.op, op.base_version, r.status, r.version ?? null, r.seq ?? null, r.reason ?? null]); }
  async getEntity(entity: string, id: string): Promise<Stored | undefined> {
    await this.c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [this.company + '/' + entity + '/' + id]); // جلوگیری از نوشتن هم‌زمان روی یک رکورد
    const r = await this.c.query('SELECT entity,entity_id,version,data,deleted,seq FROM entities WHERE entity=$1 AND entity_id=$2', [entity, id]);
    const x = r.rows[0]; return x && { ...x, version: +x.version, seq: +x.seq };
  }
  async putEntity(e: Omit<Stored, 'seq'>) {
    const r = await this.c.query("INSERT INTO entities(company_id,entity,entity_id,version,data,deleted) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(company_id,entity,entity_id) DO UPDATE SET version=excluded.version,data=excluded.data,deleted=excluded.deleted,seq=nextval(pg_get_serial_sequence('entities','seq')),updated_at=now() RETURNING seq", [this.company, e.entity, e.entity_id, e.version, e.data, e.deleted]);
    await this.c.query("UPDATE sync_conflicts SET status='resolved' WHERE company_id=$1 AND entity=$2 AND entity_id=$3 AND status='open'", [this.company, e.entity, e.entity_id]);
    return +r.rows[0].seq;
  }
  async findJournalByKey(key: string) { const r = await this.c.query("SELECT entity,entity_id,version,data,deleted,seq FROM entities WHERE entity='journals' AND NOT deleted AND data->>'key'=$1 LIMIT 1", [key]); const x = r.rows[0]; return x && { ...x, version: +x.version, seq: +x.seq }; }
  async saveConflict(op: Op, s: Stored | undefined, reason: string) { await this.c.query('INSERT INTO sync_conflicts(company_id,op_id,entity,entity_id,reason,server_version,server_data,client_payload) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [this.company, op.op_id, op.entity, op.entity_id, reason, s?.version ?? null, s?.data ?? null, op.payload]); }
  async changesSince(seq: number, limit: number) { const r = await this.c.query('SELECT entity,entity_id,version,data,deleted,seq FROM entities WHERE seq>$1 ORDER BY seq LIMIT $2', [seq, limit]); return r.rows.map(x => ({ ...x, version: +x.version, seq: +x.seq })); }
}
