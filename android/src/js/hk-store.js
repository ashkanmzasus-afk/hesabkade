/* لایه ذخیره‌سازی SQLite حساب‌کده. منبع اصلی داده SQLite است؛ localStorage فقط آینه سریع برای برنامه فعلی است. */
(function(root){
'use strict';
var KEY='anbar_db_v1';
function djb(s){var h=5381,i=s.length;while(i)h=(h*33)^s.charCodeAt(--i);return (h>>>0).toString(36)+s.length.toString(36)}
function uuid(){if(root.crypto&&root.crypto.randomUUID)return root.crypto.randomUUID();return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,function(c){var r=Math.random()*16|0;return (c=='x'?r:(r&3|8)).toString(16)})}
var n=function(v){return v==null||v===''?null:+v},s=function(v){return v==null?null:String(v)};
var DEFS=[
 {p:['products'],t:'products',c:function(x){return {code:s(x.code),name:s(x.name)||'',unit:s(x.unit),min_stock:+x.min||0,sell_price:+x.price||0}}},
 {p:['parties'],t:'parties',c:function(x){return {type:s(x.type),name:s(x.name)||''}}},
 {p:['invoices'],t:'invoices',c:function(x){return {no:n(x.no),type:x.type,is_return:x.ret?1:0,inv_date:s(x.date),party_id:s(x.partyId),paid:+x.paid||0,discount:+x.discount||0,tax_rate:+x.taxRate||0}},
  ch:{t:'invoice_items',fk:'invoice_id',rows:function(x){return (x.items||[]).map(function(i,k){return {line_no:k,product_id:s(i.pid),warehouse_id:s(i.wid),qty:+i.qty||0,price:+i.price||0}})}}},
 {p:['payments'],t:'payments',c:function(x){return {party_id:s(x.partyId),amount:+x.amount||0,pay_date:s(x.date),note:s(x.note)}}},
 {p:['cheques'],t:'cheques',c:function(x){return {chq_type:x.type,chq_no:s(x.no),amount:+x.amount||0,due_date:s(x.date),party_id:s(x.partyId),status:s(x.status)}}},
 {p:['orders'],t:'orders',c:function(x){return {no:n(x.no),party_id:s(x.partyId),ord_date:s(x.date)}}},
 {p:['proformas'],t:'proformas',c:function(x){return {no:n(x.no),party_id:s(x.partyId),pf_date:s(x.date)}}},
 {p:['transfers'],t:'transfers',c:function(x){return {no:n(x.no),from_wh:s(x.from),to_wh:s(x.to),tr_date:s(x.date)}}},
 {p:['accounting','warehouses'],t:'warehouses',c:function(x){return {code:s(x.code),name:s(x.name)||'',active:x.active===false?0:1,is_default:x.default?1:0}}},
 {p:['accounting','accounts'],t:'accounts',c:function(x){return {code:s(x.code),name:s(x.name)||'',nature:x.nature||null,level:n(x.level),parent_code:s(x.parentCode),party_id:s(x.partyId),active:x.active===false?0:1,is_system:x.system?1:0}}},
 {p:['accounting','journals'],t:'journals',c:function(x){return {no:n(x.no),j_date:s(x.date),status:s(x.status),is_auto:x.auto?1:0,src_key:s(x.key),description:s(x.description)}},
  ch:{t:'journal_lines',fk:'journal_id',rows:function(x){return (x.lines||[]).map(function(l,k){return {line_no:k,account_id:s(l.accountId),debit:Math.round(l.debit||0),credit:Math.round(l.credit||0)}})}}}
];
var CORE=['products','parties','invoices','payments'];
function get(o,p){for(var i=0;i<p.length&&o;i++)o=o[p[i]];return o}
function ins(t,r,upd){var k=Object.keys(r),sql='INSERT INTO '+t+'('+k.join(',')+') VALUES('+k.map(function(){return '?'}).join(',')+')';if(upd){sql+=' ON CONFLICT('+upd.key+') DO UPDATE SET '+k.filter(function(c){return upd.skip.indexOf(c)<0}).map(function(c){return c+'=excluded.'+c}).join(',')}return [sql,k.map(function(c){return r[c]})]}
var HK={KEY:KEY,SCHEMA:'',djb:djb,uuid:uuid,DEFS:DEFS,
 /* درایورها: exec(script) | batch([[sql,params]]) اتمیک | all(sql,params) */
 capacitorDriver:function(plugin,name){var o={database:name||'hesabkade'};return plugin.createConnection(Object.assign({version:1,encrypted:false,mode:'no-encryption'},o)).catch(function(){}).then(function(){return plugin.open(o)}).then(function(){return {
  exec:function(sql){return plugin.execute(Object.assign({statements:sql,transaction:false},o))},
  batch:function(a){return plugin.executeSet(Object.assign({set:a.map(function(x){return {statement:x[0],values:x[1]}}),transaction:true},o))},
  all:function(sql,p){return plugin.query(Object.assign({statement:sql,values:p||[]},o)).then(function(r){return r.values||[]})}}})},
 open:async function(driver){var st={d:driver,known:{},kvh:{},device:null,lastHash:null};
  await driver.exec(HK.SCHEMA);
  for(var i=0;i<DEFS.length;i++){var T=DEFS[i].t,rows=await driver.all('SELECT id,h FROM '+T);st.known[T]={};rows.forEach(function(r){st.known[T][r.id]=r.h})}
  (await driver.all('SELECT key,h FROM kv')).forEach(function(r){st.kvh[r.key]=r.h});
  var m={};(await driver.all('SELECT key,value FROM meta')).forEach(function(r){m[r.key]=r.value});
  if(!m.device_id){m.device_id='dev_'+uuid();await driver.batch([['INSERT INTO meta(key,value) VALUES(?,?)',['device_id',m.device_id]]])}
  st.device=m.device_id;st.lastHash=m.persisted_hash||null;st.meta=m;return st},
 load:async function(st){var db={},any=false,d=st.d;
  (await d.all('SELECT key,value FROM kv')).forEach(function(r){any=true;var v=JSON.parse(r.value);if(r.key=='root')Object.assign(db,v);else{db.accounting=Object.assign(db.accounting||{},v)}});
  for(var i=0;i<DEFS.length;i++){var D=DEFS[i],rows=await d.all('SELECT data FROM '+D.t+' ORDER BY rowid');if(rows.length)any=true;var o=db;for(var k=0;k<D.p.length-1;k++)o=o[D.p[k]]=o[D.p[k]]||{};if(rows.length||D.p.length==1&&CORE.indexOf(D.p[0])>=0)o[D.p[D.p.length-1]]=rows.map(function(r){return JSON.parse(r.data)})}
  return any?db:null},
 persist:async function(st,db,opt){opt=opt||{};var now=new Date().toISOString(),stm=[],cnt=0,pend={kv:{},known:{}};
  function ob(ent,id,op,payload){if(opt.noOutbox)return;stm.push(ins('outbox',{op_id:uuid(),device_id:st.device,entity:ent,entity_id:id,op:op,payload:payload,created_at:now}))}
  DEFS.forEach(function(D){var list=get(db,D.p)||[],seen={},kn=st.known[D.t];pend.known[D.t]={};
   list.forEach(function(x){var id=String(x.id);seen[id]=1;var js=JSON.stringify(x),h=djb(js);pend.known[D.t][id]=h;if(kn[id]===h)return;cnt++;
    var r=Object.assign({id:id,uuid:uuid()},D.c(x),{data:js,h:h,updated_at:now});
    stm.push(ins(D.t,r,{key:'id',skip:['id','uuid']}));
    if(D.ch){stm.push(['DELETE FROM '+D.ch.t+' WHERE '+D.ch.fk+'=?',[id]]);D.ch.rows(x).forEach(function(c){var q={};q[D.ch.fk]=id;stm.push(ins(D.ch.t,Object.assign(q,c)))})}
    ob(D.t,id,'upsert',js)});
   Object.keys(kn).forEach(function(id){if(seen[id])return;cnt++;stm.push(['DELETE FROM '+D.t+' WHERE id=?',[id]]);ob(D.t,id,'delete',null)})});
  var rootO={},acc=Object.assign({},db.accounting);Object.keys(db).forEach(function(k){if(k!='accounting'&&DEFS.every(function(D){return D.p.length>1||D.p[0]!=k}))rootO[k]=db[k]});
  DEFS.forEach(function(D){if(D.p.length==2)delete acc[D.p[1]]});
  [['root',rootO],['accounting',acc]].forEach(function(e){var js=JSON.stringify(e[1]),h=djb(js);pend.kv[e[0]]=h;if(st.kvh[e[0]]===h)return;cnt++;stm.push(ins('kv',{key:e[0],value:js,h:h,updated_at:now},{key:'key',skip:['key']}));ob('settings',e[0],'upsert',js)});
  var th=djb(JSON.stringify(db));stm.push(ins('meta',{key:'persisted_hash',value:th},{key:'key',skip:['key']}));
  await st.d.batch(stm);st.known=pend.known;Object.assign(st.kvh,pend.kv);st.lastHash=th;return cnt},
 pending:function(st){return st.d.all("SELECT op_id,entity,entity_id,op,created_at FROM outbox WHERE status='pending' ORDER BY seq")}
};
if(typeof module!=='undefined')module.exports=HK;else root.HKStore=HK;
})(typeof window!=='undefined'?window:globalThis);
