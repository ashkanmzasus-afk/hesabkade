const vm=require('vm'),fs=require('fs');
const stub=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'':stub(),apply:()=>stub(),set:()=>true});
const store={};
const ctx={document:stub(),window:{},navigator:{onLine:false},setInterval(){},setTimeout(){},clearTimeout(){},alert(){},confirm:()=>true,console,
 localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v}};
ctx.addEventListener=function(){};ctx.window=ctx;vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/app.js','utf8'),ctx);
const run=c=>vm.runInContext(c,ctx);
let fails=0;const ok=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);if(!c)fails++};

run(`db.accounting.warehouses.push({id:'wh2',code:'WH-002',name:'دوم',active:true,default:false});
db.products=[{id:'p1',name:'چسب',oq:10,oc:100,price:150,min:0}];
db.parties=[{id:'c1',name:'مشتری',type:'customer'},{id:'s1',name:'تامین',type:'supplier'}];
db.invoices=[{id:'i1',no:1,type:'buy',date:'2026-01-01',partyId:'s1',items:[{pid:'p1',qty:10,price:120,wid:'wh2'}],discount:0,paid:300},
 {id:'i2',no:2,type:'sell',date:'2026-01-05',partyId:'c1',items:[{pid:'p1',qty:8,price:150}],discount:0,paid:200}];
save();`);
const jc=()=>run('db.accounting.journals.length');
const st=()=>run(`(function(){var c=calc(db.invoices);return [c.st.p1,c.stw.p1.wh_main||0,c.stw.p1.wh2||0,c.profit]})()`);
const bl=()=>{const m=run(`(function(){var m={};db.accounting.journals.filter(function(j){return j.status==='posted'}).forEach(function(j){j.lines.forEach(function(l){m[l.accountId]=(m[l.accountId]||0)+l.debit-l.credit})});return m})()`);return m};
const val=()=>run(`(function(){var c=calc(db.invoices),v=0;db.products.forEach(function(p){v+=(c.st[p.id]||0)*(c.av[p.id]||0)});return v*10})()`);
let s0=st();ok('warehouse split sums to total '+s0,s0[0]===12&&s0[1]+s0[2]===12);
const n0=jc();
run(`db.invoices.push({id:'r1',no:3,type:'sell',ret:true,date:'2026-01-06',partyId:'c1',items:[{pid:'p1',qty:3,price:150}],discount:0,paid:100});save()`);
let s1=st();ok('sales return restores stock 12->15 & profit drops',s1[0]===15&&s1[3]<s0[3]);
run(`db.invoices.push({id:'r2',no:4,type:'buy',ret:true,date:'2026-01-07',partyId:'s1',items:[{pid:'p1',qty:2,price:120,wid:'wh2'}],discount:0,paid:0});save()`);
let s2=st();ok('purchase return removes stock 15->13',s2[0]===13&&s2[2]===s0[2]-2);
ok('journals balanced',run(`db.accounting.journals.filter(function(j){var z=journalTotals(j);return z.debit!==z.credit}).length`)===0);
ok('inventory ledger = stock value',Math.abs(bl().acc_1500-val())<=10);
ok('customer ledger = bal()',Math.abs(bl()[run(`partyAcc('c1').id`)]-run(`bal(Q('c1'))*10`))<=10);
ok('supplier ledger = -bal()',Math.abs(-bl()[run(`partyAcc('s1').id`)]-run(`bal(Q('s1'))*10`))<=10);
const n1=jc();run('save();save()');ok('no dup docs',jc()===n1&&n1===n0+2);
run(`db.transfers=[{id:'t1',no:1,date:'2026-01-08',from:'wh_main',to:'wh2',items:[{pid:'p1',qty:1}]}];save()`);
let s3=st();ok('transfer moves 1 unit, total same, no new journal',s3[0]===13&&s3[2]===s2[2]+1&&jc()===n1);
run(`db.accounting.blockNegative=true;var t=db.invoices.length;ed={id:null,no:9,type:'sell',date:today(),partyId:'c1',items:[{pid:'p1',qty:99,price:1,wid:'wh_main'}],discount:0,paid:0};saveInv();`);
ok('negative stock blocked',run(`db.invoices.length`)===run(`db.invoices.length`)&&run(`db.invoices.filter(function(i){return i.no===9}).length`)===0);
console.log(fails?'FAILURES '+fails:'ALL OK');
