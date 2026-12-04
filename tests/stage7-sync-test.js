const HKS=require('../pwa/hk-sync.js'),{SyncEngine}=require('./core/sync-engine'),{MemoryRepo}=require('./core/memory-repo');
let fails=0;const ok=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);if(!c)fails++};
const repo=new MemoryRepo(),eng=new SyncEngine(repo);let n=0,dropAck=0,posts=0;
const mkFetch=()=>async(url,o)=>{const p=url.split('/api/v1')[1],res=(b,s=200)=>({ok:s<300,status:s,json:async()=>b});
 if(p.startsWith('/auth/request-code')){return res({ok:true,expires_in:600})}
 if(p.startsWith('/auth/verify-code')){const b=JSON.parse(o.body);return b.code==='123456'?res({token:'t',role:'owner',email:b.email}):res({message:'bad code'},401)}
 if(!/Bearer t/.test(o.headers.Authorization||''))return res({},401);
 if(p.startsWith('/sync/push')){posts++;const r={results:await eng.push(JSON.parse(o.body).ops,'owner')};if(dropAck){dropAck--;throw new Error('network down')}return res(r)}
 const q=new URLSearchParams(p.split('?')[1]);return res(await eng.pull(+q.get('since'),+q.get('limit')))};
function device(){const store={},db={name:'ش',products:[],parties:[],invoices:[],payments:[],accounting:{warehouses:[{id:'wh_main',name:'اصلی',default:true}],accounts:[{id:'acc_1110',code:'1110',system:true},{id:'acc_14100001',code:'14100001',partyId:'c1'}],journals:[]}};
 const ctx={db,store,hk:HKS.create({getDb:()=>ctx.db,storage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v},fetch:mkFetch(),uuid:()=>'u'+(++n),onApplied(){ctx.applied=(ctx.applied||0)+1}})};return ctx}
const URL='https://srv.example.com';
async function connect(hk,email='owner@gmail.com'){await hk.requestCode(URL,email);return hk.verifyCode(email,'123456')}
(async()=>{
 const A=device(),B=device();
 let bad=false;try{await A.hk.requestCode('http://evil.com','owner@gmail.com')}catch(e){bad=true}ok('plain http (non-localhost) refused',bad);
 bad=false;try{await A.hk.requestCode(URL,'not-an-email')}catch(e){bad=true}ok('invalid non-Gmail address refused',bad&&!A.hk.status().loggedIn);
 await connect(A.hk);await connect(B.hk);
 A.db.products.push({id:'p1',name:'چسب'});A.db.parties.push({id:'c1',name:'مشتری',type:'customer'});
 A.db.invoices.push({id:'i1',no:1,type:'sell',items:[{pid:'p1',qty:2,price:5}]});
 A.db.accounting.journals.push({id:'aj',auto:true,key:'inv:i1',lines:[{accountId:'acc_14100001',debit:10,credit:0},{accountId:'acc_1110',debit:0,credit:10}]},{id:'mj',key:'man:1',status:'posted',lines:[{accountId:'a',debit:10,credit:0},{accountId:'b',debit:0,credit:10}]});
 let s=await A.hk.sync();ok('A pushes (no error, queue empty): '+JSON.stringify(s.lastError),!s.lastError&&s.pending===0);
 ok('auto journals & party accounts sync; system accounts stay local',repo.ents.has('journals/aj')&&repo.ents.has('journals/mj')&&repo.ents.has('accounts/acc_14100001')&&!repo.ents.has('accounts/acc_1110'));
 s=await B.hk.sync();ok('B pulls A data',B.db.products.length===1&&B.db.invoices[0].no===1&&B.db.accounting.journals.some(j=>j.id==='mj')&&B.db.accounting.journals.some(j=>j.id==='aj')&&B.db.accounting.accounts.some(a=>a.id==='acc_14100001')&&B.applied===1);
 ok('B has no pending after pull (no echo)',B.hk.status().pending===0);
 const p0=posts;await B.hk.sync();ok('idle sync pushes nothing',posts===p0);
 B.db.products[0].name='چسب۲';await B.hk.sync();await A.hk.sync();ok('B edit reaches A',A.db.products[0].name==='چسب۲');
 // تعارض هم‌زمان
 A.db.products[0].name='نسخه A';B.db.products[0].name='نسخه B';
 await A.hk.sync();s=await B.hk.sync();
 ok('concurrent edit → conflict on B, server keeps A',s.conflicts.length===1&&repo.ents.get('products/p1').data.name==='نسخه A');
 ok('B keeps its local value until resolved',B.db.products[0].name==='نسخه B');
 await B.hk.sync();ok('conflicted key not re-pushed repeatedly',B.hk.status().conflicts.length===1&&B.hk.status().pending===0);
 await B.hk.resolve(B.hk.status().conflicts[0].op.op_id,'server');ok('resolve=server adopts server value',B.db.products[0].name==='نسخه A'&&B.hk.status().conflicts.length===0);
 A.db.products[0].name='A3';B.db.products[0].name='B3';await A.hk.sync();await B.hk.sync();
 await B.hk.resolve(B.hk.status().conflicts[0].op.op_id,'mine');await B.hk.sync();
 ok('resolve=mine re-sends on top of server version',repo.ents.get('products/p1').data.name==='B3'&&B.hk.status().conflicts.length===0);
 await A.hk.sync();ok('A receives resolved value',A.db.products[0].name==='B3');
 // قطع شبکه بعد از اعمال در سرور (ack گم‌شده) → ارسال مجدد بدون تکرار
 A.db.payments.push({id:'y1',partyId:'c1',amount:50});dropAck=1;const before=repo.seq;
 s=await A.hk.sync();ok('lost ack: error reported, op kept queued',!!s.lastError&&s.pending===1&&repo.seq===before+1);
 s=await A.hk.sync();ok('retry with same op_id → no duplicate on server',s.pending===0&&repo.seq===before+1&&[...repo.ents.keys()].filter(k=>k.startsWith('payments/')).length===1);
 // حذف
 A.db.payments=A.db.payments.filter(x=>x.id!=='y1');await A.hk.sync();await B.hk.sync();ok('delete propagates',B.db.payments.length===0||!B.db.payments.some(x=>x.id==='y1'));
 // ماندگاری صف بعد از «بستن برنامه»
 A.db.products.push({id:'p2',name:'کالا۲'});A.hk.status();const A2=HKS.create({getDb:()=>A.db,storage:{getItem:k=>A.store[k]??null,setItem:(k,v)=>A.store[k]=v},fetch:mkFetch(),uuid:()=>'u'+(++n)});
 await A.hk.sync();ok('state persisted & reloadable',A2.status().loggedIn&&A2.status().url===URL);
 // دستگاه سوم با داده خودش: سرور برنده در رکوردهای مشترک
 const C=device();C.db.accounting.warehouses[0].name='محلی';await connect(C.hk);await C.hk.sync();
 ok('first connection preserves differing local record as conflict',C.db.accounting.warehouses[0].name==='محلی'&&C.db.products.length===2&&C.hk.status().conflicts.length===1);
 // 401
 const D=device();await connect(D.hk);D.hk._state().token='bad';D.db.products.push({id:'p9',name:'x'});s=await D.hk.sync();
 ok('401 → logged out, queue preserved',!s.loggedIn&&/دوباره وارد/.test(s.lastError));
 console.log(fails?'FAILURES '+fails:'ALL OK');process.exit(fails?1:0)})();
