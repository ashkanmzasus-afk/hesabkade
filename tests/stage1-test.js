const vm=require('vm'),fs=require('fs');
const stub=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'':stub(),apply:()=>stub(),set:()=>true});
const store={};
const ctx={document:stub(),window:{},navigator:{onLine:false},setInterval(){},setTimeout(){},clearTimeout(){},alert(){},confirm:()=>true,console,
 localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v}};
ctx.addEventListener=function(){};ctx.window=ctx;vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/app.js','utf8'),ctx);
const run=c=>vm.runInContext(c,ctx);
let fails=0;const ok=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);if(!c)fails++};
run(`
db.products=[{id:'p1',name:'چسب',oq:10,oc:100,price:150,min:0}];
db.parties=[{id:'c1',name:'مشتری',type:'customer'},{id:'s1',name:'تامین',type:'supplier'}];
db.invoices=[{id:'i1',no:1,type:'buy',date:'2026-01-01',partyId:'s1',items:[{pid:'p1',qty:10,price:120}],discount:100,paid:500,taxRate:10,taxIncl:false},
 {id:'i2',no:2,type:'sell',date:'2026-01-05',partyId:'c1',items:[{pid:'p1',qty:4,price:150}],discount:0,paid:200,taxRate:10,taxIncl:true},
 {id:'i3',no:3,type:'sell',date:'2026-01-06',partyId:'c1',items:[{pid:'p1',qty:2,price:155}],discount:10,paid:0}];
db.payments=[{id:'y1',partyId:'c1',amount:100,date:'2026-01-07',note:''},{id:'y2',partyId:'s1',amount:-50,date:'2026-01-07',note:''}];
db.cheques=[{id:'q1',type:'in',no:'1',amount:300,date:'2026-02-01',partyId:'c1',status:'pending'},{id:'q2',type:'out',no:'2',amount:200,date:'2026-02-02',partyId:'s1',status:'done',doneAt:'2026-02-02'}];
save();`);
const bal=()=>run(`(function(){var m={};db.accounting.journals.filter(function(j){return j.status==='posted'}).forEach(function(j){j.lines.forEach(function(l){m[l.accountId]=(m[l.accountId]||0)+l.debit-l.credit})});return m})()`);
const jc=()=>run('db.accounting.journals.length');
const bad=run(`db.accounting.journals.filter(function(j){var z=journalTotals(j);return z.debit!==z.credit}).length`);
ok('all journals balanced',bad===0);
const n1=jc();run('save();save();save()');ok('no duplicates on re-save ('+n1+')',jc()===n1);
const b=bal();const tot=Object.values(b).reduce((a,x)=>a+x,0);ok('trial balance zero',tot===0);
const invVal=run(`(function(){var c=calc(db.invoices),v=0;db.products.forEach(function(p){v+=(c.st[p.id]||0)*(c.av[p.id]||0)});return v*10})()`);
ok('inventory ledger = stock value (disc. on purchase excluded) '+b.acc_1500+' vs '+invVal,Math.abs(b.acc_1500-invVal)<=10);
const cust=run(`(function(){var p=Q('c1'),a=partyAcc('c1');return [bal(p)*10,a.id]})()`);
ok('customer ledger + pending cheque = bal() '+cust[0]+' vs '+b[cust[1]],Math.abs(b[cust[1]]+3000-cust[0])<=10);
const sup=run(`(function(){var a=partyAcc('s1');return [bal(Q('s1'))*10,a.id]})()`);
console.log('supplier bal() (invoice+payments)',sup[0],'ledger(credit +)',-b[sup[1]]);
run(`db.invoices[1].items[0].qty=3;save()`);ok('edit keeps count',jc()===n1);
run(`db.invoices=db.invoices.filter(function(i){return i.id!='i3'});save()`);
ok('delete voids journal',run(`db.accounting.journals.filter(function(j){return j.status==='void'}).length`)===1&&jc()===n1);
run(`db.invoices.push({id:'i3',no:3,type:'sell',date:'2026-01-06',partyId:'c1',items:[{pid:'p1',qty:2,price:155}],discount:10,paid:0});save()`);
ok('restore revives, no new doc',jc()===n1&&run(`db.accounting.journals.filter(function(j){return j.status==='void'}).length`)===0);
ok('tax: excl total',run(`tot(db.invoices[0])`)===1100+110);
console.log(fails?'FAILURES '+fails:'ALL OK');
