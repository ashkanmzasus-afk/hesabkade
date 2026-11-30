// آزمون اتصال به Google Drive — با Drive شبیه‌سازی‌شده در حافظه (هیچ ارتباط واقعی با گوگل برقرار نمی‌شود)
const vm=require('vm'),fs=require('fs'),path=require('path');
let fails=0;const ok=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);if(!c)fails++};
const root=path.resolve(__dirname,'..');
const Drive=require('../pwa/hk-gdrive.js');

/* ادغام سه‌طرفه واقعی برنامه را از اسکریپت اصلی PWA بیرون می‌کشیم */
const stub=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'':stub(),apply:()=>stub(),set:()=>true});
function loadApp(file){
 const store={};
 const ctx={location:{protocol:'https:',origin:'https://app.example',href:'https://app.example/'},document:stub(),navigator:{onLine:true},setInterval(){},setTimeout(){},clearTimeout(){},alert(){},confirm:()=>true,console,addEventListener(){},
  localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v,removeItem:k=>{delete store[k]}},HKSync:require('../pwa/hk-sync.js'),HKDrive:Drive,
  fetch:async()=>({ok:true,status:200,json:async()=>({})})};
 ctx.window=ctx;vm.createContext(ctx);
 const html=fs.readFileSync(path.join(root,file),'utf8');
 const main=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes("var K='anbar_db_v1'"));
 vm.runInContext(main,ctx);return {ctx,store,run:c=>vm.runInContext(c,ctx),html};
}
const appVm=loadApp('pwa/index.html');
const merge3=(b,l,r)=>appVm.run('syncMerge3').call(null,b,l,r);

const fakeDrive=require('./fake-drive.js');
function device(drv,email,db0,extra){
 const store={},state={db:JSON.parse(JSON.stringify(db0)),conflicts:[],applied:0,provider:0};
 const gd=Drive.create(Object.assign({storage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v,removeItem:k=>{delete store[k]}},fetch:drv.fetch,merge3,
  getDb:()=>state.db,setDb:d=>{state.db=d},replaceLocal:d=>{state.db=d},onApplied:()=>state.applied++,onConflict:(b,l,r,p)=>state.conflicts.push(p),
  deviceId:()=>'dev-'+email,defaultClientId:'1234567890-abcdefg.apps.googleusercontent.com',
  getToken:async()=>{state.provider++;return {access_token:'tok-'+email,expires_in:3600}}},extra||{}));
 return {gd,store,state};
}
const base=()=>({name:'حساب‌کده',products:[{id:'p1',name:'کالا ۱',price:1000}],parties:[{id:'c1',name:'مشتری'}],invoices:[],payments:[]});
const inv=(id,total)=>({id,no:id,type:'sell',total});

(async()=>{
 /* --- اتصال و ثبت اولیه --- */
 const drv=fakeDrive(),A=device(drv,'me@gmail.com',base()),B=device(drv,'me@gmail.com',{name:'حساب‌کده',products:[],parties:[],invoices:[],payments:[]});
 ok('before connect: not active, client id read from default',A.gd.status().active===false&&A.gd.status().hasClientId&&A.gd.status().clientIdValid);
 let t=false;try{await A.gd.sync()}catch(e){t=e.code==='noinit'}ok('sync before initial setup is refused (no silent merge without a base)',t);
 await A.gd.connect();ok('connect stores the Gmail address and needs initial step',A.gd.status().email==='me@gmail.com'&&A.gd.status().needsInitial);
 const ins=await A.gd.inspect();ok('inspect reports empty Drive without creating anything',ins.exists===false&&drv.file===null);
 await A.gd.upload();ok('initial upload creates the hidden-folder file with the app data',drv.file&&drv.doc().format===Drive.FORMAT&&drv.doc().data.products.length===1&&A.gd.status().active);
 ok('file is created inside appDataFolder only',drv.calls.some(c=>c.includes('uploadType=multipart'))&&drv.calls.every(c=>!c.includes('spaces=drive')));
 t=false;await B.gd.connect();try{await B.gd.upload()}catch(e){t=e.code==='exists'}ok('second device cannot overwrite existing Drive data without explicit replace',t&&drv.doc().data.products.length===1);
 const ins2=await B.gd.inspect();ok('inspect sees existing data (revision 1)',ins2.exists&&ins2.revision===1);
 await B.gd.restore();ok('restore replaces local data of device B with Drive data',B.state.db.products.length===1&&B.gd.status().active&&JSON.stringify(B.state.db)===JSON.stringify(A.state.db));

 /* --- همگام‌سازی عادی --- */
 let r=await A.gd.sync();ok('no change: nothing is written',r.state==='uptodate'&&!drv.calls.slice(-5).some(c=>c.startsWith('PATCH')));
 A.state.db.invoices.push(inv('i1',500));r=await A.gd.sync();ok('A local change is pushed',r.state==='pushed'&&drv.doc().data.invoices.length===1&&drv.doc().revision===2);
 r=await B.gd.sync();ok('B receives A change',r.state==='pulled'&&B.state.db.invoices.length===1&&B.state.db.invoices[0].id==='i1');

 /* --- تغییر هم‌زمان در دو دستگاه (ادغام بدون از دست رفتن) --- */
 A.state.db.invoices.push(inv('i2',700));B.state.db.invoices.push(inv('i3',900));
 await A.gd.sync();r=await B.gd.sync();
 ok('B merged both devices changes and wrote them',r.state==='merged'&&B.state.db.invoices.map(x=>x.id).sort().join()==='i1,i2,i3'&&drv.doc().data.invoices.length===3);
 r=await A.gd.sync();ok('A converges to the same data',r.state==='pulled'&&JSON.stringify(A.state.db)===JSON.stringify(B.state.db));

 /* --- تعارض واقعی: هیچ‌چیز بازنویسی نمی‌شود، تعارض یک‌بار ثبت می‌شود --- */
 A.state.db.products[0].price=1111;B.state.db.products[0].price=2222;
 await A.gd.sync();const verBefore=drv.file.version,remoteBefore=drv.file.content;
 r=await B.gd.sync();
 ok('same field changed on both devices → conflict, nothing overwritten',r.state==='conflict'&&drv.file.content===remoteBefore&&drv.file.version===verBefore&&B.state.db.products[0].price===2222);
 await B.gd.sync();await B.gd.sync();ok('repeated syncs do not flood the conflict log',B.state.conflicts.length===1&&B.gd.status().conflict&&B.gd.status().conflict.paths.length>=1);
 /* راه خروج: دریافت از Drive */
 await B.gd.restore();ok('conflict can be resolved explicitly by restoring Drive version',B.state.db.products[0].price===1111&&B.gd.status().conflict===null);
 B.state.db.products[0].price=3333;A.state.db.products[0].price=1111;await B.gd.sync();await A.gd.sync();
 ok('after resolution both devices sync normally again',A.state.db.products[0].price===3333);

 /* --- رقابت هم‌زمان روی خود فایل (نسخه عوض می‌شود بین بررسی و نوشتن) --- */
 const drv2=fakeDrive(),A2=device(drv2,'me@gmail.com',base()),B2=device(drv2,'me@gmail.com',base());
 await A2.gd.connect();await A2.gd.upload();await B2.gd.connect();await B2.gd.restore();
 A2.state.db.invoices.push(inv('a1',1));B2.state.db.invoices.push(inv('b1',2));
 drv2.hooks.afterPatch=()=>{/* بلافاصله بعد از PATCH دستگاه A، دستگاه دیگری روی آن می‌نویسد */const d=drv2.doc();d.write_id='intruder';d.revision=d.revision+1;d.data.invoices=[inv('b1',2)];drv2.file={version:drv2.file.version+1,content:JSON.stringify(d)}};
 r=await A2.gd.sync().catch(e=>({state:'err',e}));
 const ids=x=>x.state.db.invoices.map(i=>i.id).sort().join();
 ok('overwritten write is detected by read-after-write and retried (no silent loss on A)',ids(A2)==='a1,b1'&&drv2.doc().data.invoices.map(i=>i.id).sort().join()==='a1,b1');
 ok('after the race, remote contains both devices data',drv2.doc().data.invoices.length===2);

 /* --- تغییر کاربر در حین همگام‌سازی حفظ می‌شود --- */
 const drv3=fakeDrive(),A3=device(drv3,'me@gmail.com',base()),B3=device(drv3,'me@gmail.com',base());
 await A3.gd.connect();await A3.gd.upload();await B3.gd.connect();await B3.gd.restore();
 B3.state.db.invoices.push(inv('r1',10));await B3.gd.sync();
 const origFetch=drv3.fetch;let typed=false;
 // دستگاه C: درست هنگام دانلود نسخه Drive، کاربر یک فاکتور تازه ثبت می‌کند
 const A3c=device({fetch:async(u,o)=>{if(!typed&&String(u).includes('alt=media')){typed=true;A3c.state.db.invoices.push(inv('typed-meanwhile',5))}return origFetch(u,o)}},'me@gmail.com',base());
 await A3c.gd.connect();await A3c.gd.restore();
 // B تغییر جدیدی می‌فرستد؛ C همگام می‌کند و هم‌زمان کاربر چیزی تایپ می‌کند
 B3.state.db.invoices.push(inv('r2',20));await B3.gd.sync();typed=false;
 await A3c.gd.sync();
 ok('edits made while a sync is in flight are kept and then pushed',A3c.state.db.invoices.some(i=>i.id==='typed-meanwhile')&&A3c.state.db.invoices.some(i=>i.id==='r2'));
 await A3c.gd.sync();ok('the in-flight edit reaches Drive on the next cycle',drv3.doc().data.invoices.some(i=>i.id==='typed-meanwhile')&&drv3.doc().data.invoices.some(i=>i.id==='r2'));

 /* --- نشست گوگل و خطاها --- */
 const drv4=fakeDrive(),A4=device(drv4,'me@gmail.com',base());await A4.gd.connect();await A4.gd.upload();
 A4.gd._token().expires_at=0;A4.state.provider=0;A4.state.db.invoices.push(inv('t1',1));
 r=await A4.gd.sync();ok('expired token is refreshed silently once and sync continues',r.state==='pushed'&&A4.state.provider===1);
 const A5=device(drv4,'me@gmail.com',base(),{getToken:async()=>{throw Object.assign(new Error('popup blocked'),{code:'reconnect'})}});
 await A5.gd.connect().catch(()=>{});
 const S5=A5.gd._state();S5.connected=true;S5.lastSnapshot=JSON.stringify(base());S5.fileVersion='1';S5.needsReconnect=false;
 t=false;try{await A5.gd.sync()}catch(e){t=e.code==='reconnect'}ok('no valid session → reconnect required (flag set)',t&&A5.gd.status().needsReconnect);
 t=false;try{await A5.gd.sync()}catch(e){t=e.code==='reconnect'}ok('after flagged, background sync does not retry popups',t);
 drv4.fail=()=>false;
 const A6=device(drv4,'me@gmail.com',base(),{isOnline:()=>false});A6.gd._state().connected=true;A6.gd._state().lastSnapshot='{}';
 ok('offline: sync is skipped without error or request',(await A6.gd.sync()).state==='offline');
 const drv5=fakeDrive(),A7=device(drv5,'me@gmail.com',base());await A7.gd.connect();await A7.gd.upload();
 drv5.file=null;t=false;try{await A7.gd.sync()}catch(e){t=e.code==='missing'}ok('file deleted from Drive → error, never recreated silently',t&&drv5.file===null);
 const drv6=fakeDrive(),A8=device(drv6,'me@gmail.com',base());await A8.gd.connect();await A8.gd.upload();drv6.file.content='not json';drv6.file.version++;t=false;try{await A8.gd.sync()}catch(e){t=e.code==='format'}ok('corrupt Drive file is rejected and left untouched',t&&drv6.file.content==='not json');
 const drv7=fakeDrive(),A9=device(drv7,'me@gmail.com',base());await A9.gd.connect();await A9.gd.upload();drv7.failStatus=403;drv7.fail=(m,u)=>u.includes('/drive/v3/files?');
 t='';try{await A9.gd.sync()}catch(e){t=e.message}ok('Drive error gives a readable Persian message',/دسترسی|Drive/.test(t));
 ok('failed sync does not change local data',A9.state.db.products.length===1);

 /* --- حساب گوگل اشتباه --- */
 const drv8=fakeDrive(),Ax=device(drv8,'me@gmail.com',base());await Ax.gd.connect();await Ax.gd.upload();
 Ax.gd._token().expires_at=0;let who='other@gmail.com';
 const Ay=device(drv8,'me@gmail.com',base(),{getToken:async()=>({access_token:'tok-'+who,expires_in:3600})});await Ay.gd.connect();await Ay.gd.restore();
 who='intruder@gmail.com';Ay.gd._token().expires_at=0;t=false;try{await Ay.gd.sync({interactive:true})}catch(e){t=e.code==='account'}ok('signing in with a different Gmail is blocked',t);

 /* --- قطع اتصال و Client ID --- */
 const sA=Ax.gd.disconnect();ok('disconnect resets sync base and token but keeps the Drive file and Client ID',!sA.active&&!sA.connected&&sA.hasClientId&&drv8.file!==null&&Ax.gd._token()===null);
 t=false;try{Ax.gd.setClientId('not-an-id')}catch(e){t=e.code==='clientid'}ok('invalid Client ID is rejected',t);
 Ax.gd.setClientId('999-abc.apps.googleusercontent.com');ok('valid Client ID is accepted',Ax.gd.status().clientId==='999-abc.apps.googleusercontent.com');
 ok('storage never contains passwords or the whole database',!Object.values(Ax.store).join('').includes('کالا ۱'));

 /* --- اتصال بدون Client ID --- */
 const Az=device(fakeDrive(),'me@gmail.com',base(),{defaultClientId:''});t=false;try{await Az.gd.connect()}catch(e){t=e.code==='noclient'}ok('connect without Client ID asks for it (no popup)',t&&Az.state.provider===0);

 console.log(fails?'FAILURES '+fails:'ALL OK');process.exit(fails?1:0);
})().catch(e=>{console.log('FAIL exception '+(e&&e.stack||e));process.exit(1)});
