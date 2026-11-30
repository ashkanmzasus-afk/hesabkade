const vm=require('vm'),fs=require('fs');
const stub=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'':stub(),apply:()=>stub(),set:()=>true});
const store={};
const ctx={document:stub(),window:{},navigator:{onLine:false},setInterval(){},setTimeout(){},clearTimeout(){},alert(){},confirm:()=>true,console,
 localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v}};
ctx.addEventListener=function(){};ctx.window=ctx;vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname+'/app.js','utf8'),ctx);
const run=c=>vm.runInContext(c,ctx);
let fails=0;const ok=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);if(!c)fails++};


const jc=()=>run('db.accounting.journals.length');
run(`db.products=[{id:'p1',name:'چسب',oq:10,oc:100,price:150,min:0}];
db.parties=[{id:'c1',name:'مشتری',type:'customer'},{id:'s1',name:'تامین',type:'supplier'}];
db.invoices=[{id:'i1',no:1,type:'buy',date:'2026-01-01',partyId:'s1',items:[{pid:'p1',qty:10,price:120}],discount:0,paid:300,taxRate:10},
 {id:'i2',no:2,type:'sell',date:'2026-01-05',partyId:'c1',items:[{pid:'p1',qty:8,price:150}],discount:20,paid:200,taxRate:10},
 {id:'i3',no:3,type:'sell',ret:true,date:'2026-01-06',partyId:'c1',items:[{pid:'p1',qty:3,price:150}],discount:0,paid:100,taxRate:10}];
db.payments=[{id:'y1',partyId:'c1',amount:100,date:'2026-01-07',note:''}];
db.accounting.journals.push({id:'m1',no:99,date:'2026-01-09',description:'اجاره',status:'posted',lines:[{accountId:'acc_6100',debit:500,credit:0},{accountId:'acc_1110',debit:0,credit:500}]});
save();`);
const bs=run('repBS()'),pl=run('repPL()'),tx=run('repTax()'),dt=run('repDebt()');
ok('balance sheet balances (diff '+bs.diff+')',bs.diff===0&&bs.assets>0);
const cp=run('calc(db.invoices).profit*10');
ok('P&L net = calc profit - rent - sales discount ('+pl.net+' vs '+cp+')',Math.abs(pl.net-(cp-500-200))<=20);
ok('tax: collected - paid',tx.col>0&&tx.paid>0&&tx.net===tx.col-tx.paid);
const c1=run(`bal(Q('c1'))*10`),s1=run(`bal(Q('s1'))*10`);
ok('debtors/creditors match party balances',Math.abs(dt.td-c1)<=10&&Math.abs(dt.tc-s1)<=10);
const L=run(`repLedger(accByCode(partyAcc('c1').code))`);let r=L.open;L.rows.forEach(x=>r+=x.d-x.c);
ok('party ledger final = customer balance',Math.abs(r-c1)<=10);
const L2=run(`repLedger(accByCode('1410'))`);let r2=0;L2.rows.forEach(x=>r2+=x.d-x.c);ok('moin 1410 includes children',Math.abs(r2-c1)<=10);
const sign=run(`repFrom='2026-01-06';repLedger(accByCode('1110')).open`);ok('period opening balance computed',typeof sign==='number');
['bs','pl','led','debt','tax','trade'].forEach(k=>{run(`repFrom='';repTo='';repKind='${k}'`);let h='';try{h=run('vRep()')}catch(e){h=''}ok('view '+k+' renders',h.length>200)});
console.log(fails?'FAILURES '+fails:'ALL OK');
