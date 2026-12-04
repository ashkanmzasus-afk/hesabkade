const vm=require('vm'),fs=require('fs'),assert=require('assert');
const {DatabaseSync}=require('node:sqlite'),os=require('node:os'),path=require('node:path');
const HK=require('../android/src/js/hk-store.js');HK.SCHEMA=fs.readFileSync(__dirname+'/../database/sqlite-schema.sql','utf8');
let fails=0;const ok=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);if(!c)fails++};
function driver(file){const d=new DatabaseSync(file);return {raw:d,exec:async s=>d.exec(s),all:async(q,p)=>d.prepare(q).all(...(p||[])).map(r=>({...r})),
 batch:async a=>{d.exec('BEGIN');try{a.forEach(([q,p])=>d.prepare(q).run(...p));d.exec('COMMIT')}catch(e){d.exec('ROLLBACK');throw e}}}}
// داده واقعی از خود برنامه (مرحله ۳) با فاکتور، برگشت، انتقال، چک و اسناد خودکار
const stub=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'':stub(),apply:()=>stub(),set:()=>true});
const store={},ctx={document:stub(),navigator:{onLine:false},setInterval(){},setTimeout(){},clearTimeout(){},alert(){},confirm:()=>true,console,addEventListener(){},localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v}};ctx.window=ctx;vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/app.js','utf8'),ctx);
vm.runInContext(`db.products=[{id:'p1',name:'چسب',code:'A1',unit:'عدد',oq:10,oc:100,price:150,min:2}];
db.parties=[{id:'c1',name:'مشتری',type:'customer'},{id:'s1',name:'تامین',type:'supplier'}];
db.invoices=[{id:'i1',no:1,type:'buy',date:'2026-01-01',partyId:'s1',items:[{pid:'p1',qty:10,price:120}],discount:0,paid:300,taxRate:10},{id:'i2',no:2,type:'sell',date:'2026-01-05',partyId:'c1',items:[{pid:'p1',qty:4,price:150}],discount:0,paid:200},{id:'i3',no:3,type:'sell',ret:true,date:'2026-01-06',partyId:'c1',items:[{pid:'p1',qty:1,price:150}],discount:0,paid:0}];
db.payments=[{id:'y1',partyId:'c1',amount:100,date:'2026-01-07',note:'x'}];db.cheques=[{id:'q1',type:'in',no:'1',amount:300,date:'2026-02-01',partyId:'c1',status:'pending'}];
db.transfers=[{id:'t1',no:1,date:'2026-01-08',from:'wh_main',to:'wh_main',items:[{pid:'p1',qty:1}]}];save();`,ctx);
const DB=JSON.parse(JSON.stringify(vm.runInContext('db',ctx)));
(async()=>{
 const f=path.join(os.tmpdir(),'hesabkade-sqlite-test-'+process.pid+'.sqlite');try{fs.unlinkSync(f)}catch(e){}
 let st=await HK.open(driver(f));
 await HK.persist(st,DB,{noOutbox:true});
 ok('legacy migration writes no outbox flood',(await HK.pending(st)).length===0);
 const n=t=>st.d.all('SELECT COUNT(*) c FROM '+t).then(r=>r[0].c);
 ok('rows in typed tables ('+await n('invoices')+' inv, '+await n('journals')+' journals)',await n('invoices')===3&&await n('invoice_items')===3&&await n('journals')>=3&&await n('journal_lines')>=6&&await n('accounts')>20);
 // «بستن و بازکردن برنامه»: اتصال جدید روی همان فایل
 st.d.raw.close();st=await HK.open(driver(f));
 const back=await HK.load(st);
 ok('data identical after close/reopen',JSON.stringify(back)===JSON.stringify(DB)||(()=>{try{assert.deepStrictEqual(back,DB);return true}catch(e){console.log(e.message.slice(0,300));return false}})());
 ok('persisted hash survives restart',st.lastHash===HK.djb(JSON.stringify(DB)));
 ok('unchanged persist = 0 writes',await HK.persist(st,back)===0&&(await HK.pending(st)).length===0);
 const bad=await st.d.all('SELECT * FROM v_journal_balance WHERE debit<>credit');
 ok('every stored journal balanced in SQL',bad.length===0);
 const d2=JSON.parse(JSON.stringify(back));d2.invoices[1].items[0].qty=3;d2.invoices[1].paid=250;
 ok('edit one invoice = 1 upsert op',await HK.persist(st,d2)>=1);
 let p=await HK.pending(st);ok('outbox has upsert for i2 with unique op_id',p.some(x=>x.entity=='invoices'&&x.entity_id=='i2'&&x.op=='upsert')&&new Set(p.map(x=>x.op_id)).size===p.length);
 ok('items rows rewritten',(await st.d.all("SELECT qty FROM invoice_items WHERE invoice_id='i2'"))[0].qty===3);
 const d3=JSON.parse(JSON.stringify(d2));d3.invoices=d3.invoices.filter(i=>i.id!='i3');await HK.persist(st,d3);
 p=await HK.pending(st);ok('delete → delete op + cascade',p.some(x=>x.entity_id=='i3'&&x.op=='delete')&&(await st.d.all("SELECT 1 FROM invoice_items WHERE invoice_id='i3'")).length===0);
 const before=await n('invoices'),d4=JSON.parse(JSON.stringify(d3));d4.invoices.push({id:'bad',no:9,type:'bogus',items:[],date:'2026-01-01'});
 let threw=false;try{await HK.persist(st,d4)}catch(e){threw=true}
 ok('invalid write rolls back atomically',threw&&await n('invoices')===before);
 ok('uuid assigned & stable for existing rows',(await st.d.all('SELECT COUNT(DISTINCT uuid) c FROM invoices'))[0].c===2);
 console.log(fails?'FAILURES '+fails:'ALL OK');process.exit(fails?1:0)})().catch(e=>{console.error(e);process.exit(1)});
