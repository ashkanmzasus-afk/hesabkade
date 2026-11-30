// آزمون سرتاسری: خود برنامه (نسخه PWA و نسخه تک‌فایلی) + دکمه‌ها/کارت Google Drive + Drive و Google Identity شبیه‌سازی‌شده
const vm=require('vm'),fs=require('fs'),path=require('path');
const fakeDrive=require('./fake-drive.js');
let fails=0;const ok=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);if(!c)fails++};
const root=path.resolve(__dirname,'..');
const CID='1234567890-abcdefg.apps.googleusercontent.com';

function loadApp(file,drv,email,opts){
 opts=opts||{};
 const store={},els={'#app':{innerHTML:''}},timers=[],alerts=[],downloads=[];
 const mk=()=>({textContent:'',innerHTML:'',value:'',checked:false,style:{},classList:{add(){},remove(){},toggle(){}},addEventListener(){},setAttribute(){},focus(){},remove(){}});
 const elsProxy=new Proxy(els,{get:(t,k)=>typeof k==='string'&&k[0]==='#'&&k!=='#gdCid'&&k!=='#gdBar'&&!(k in t)?(t[k]=mk()):t[k]});
 const document={querySelector:s=>elsProxy[s]||null,getElementById:id=>els['#'+id]||null,createElement:t=>{const o=mk();Object.defineProperty(o,'id',{set(v){els['#'+v]=o},get(){return ''}});o.click=()=>downloads.push(1);Object.defineProperty(o,'download',{set(v){downloads.push(v)}});return o},body:{appendChild(){}},head:{appendChild(){}},addEventListener(){},querySelectorAll:()=>[],activeElement:null,hidden:false,title:''};
 const gis={accounts:{oauth2:{initTokenClient:cfg=>({requestAccessToken(){if(opts.gisFail)return cfg.error_callback({type:'popup_failed_to_open'});cfg.callback({access_token:'tok-'+email,expires_in:3600})}}),hasGrantedAllScopes:()=>true,revoke(){drv.tokenRevoked=true}}}};
 const ctx={location:{protocol:'https:',origin:'https://app.example',href:'https://app.example/'},document,navigator:{onLine:true},setInterval(){},setTimeout:(f,ms)=>{timers.push({f,ms});return timers.length},clearTimeout(){},alert:m=>alerts.push(m),confirm:()=>true,console,addEventListener(){},
  localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v,removeItem:k=>{delete store[k]}},fetch:drv.fetch,google:gis,crypto:require('crypto').webcrypto,URL:{createObjectURL:()=>'blob:x',revokeObjectURL(){}},Blob:function(){},Date,JSON,Promise,Math,Set,Map,Array,Object,String,Number,parseInt,parseFloat,isNaN,encodeURIComponent,RegExp,Error};
 ctx.window=ctx;vm.createContext(ctx);
 const html=fs.readFileSync(path.join(root,file),'utf8');
 const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 const external=[...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m=>m[1]);
 external.forEach(f=>{const code=fs.readFileSync(path.join(root,'pwa',f),'utf8');vm.runInContext(code,ctx)});
 scripts.filter(s=>!s.includes("var K='anbar_db_v1'")&&!s.includes('serviceWorker')).forEach(s=>vm.runInContext(s,ctx));
 if(opts.clientId)ctx.localStorage.setItem('hesabkade_gdrive_v1',JSON.stringify({clientId:opts.clientId}));
 vm.runInContext(scripts.find(s=>s.includes("var K='anbar_db_v1'")),ctx);
 return {ctx,store,els,timers,alerts,downloads,html,external,run:c=>vm.runInContext(c,ctx),page:()=>{ctx.render();return els['#app'].innerHTML}};
}
const flush=()=>new Promise(r=>setImmediate(r));
async function until(fn,n){for(let i=0;i<(n||50);i++){if(fn())return true;await flush()}return fn()}

(async()=>{
 for(const file of ['pwa/index.html','app/hesabkade.html']){
  const tag=file.startsWith('pwa')?'PWA':'single-file';
  const drv=fakeDrive();
  const A=loadApp(file,drv,'me@gmail.com',{clientId:CID}),B=loadApp(file,drv,'me@gmail.com',{clientId:CID});
  ok(tag+': Drive module is loaded (external tag in PWA, inline in single-file)',A.run('!!window.HKDrive&&!!gd')&&(file.startsWith('pwa')?A.external.includes('hk-gdrive.js'):A.html.includes("hesabkade_gdrive_v1")));
  A.run("tab='sync'");let h=A.page();
  ok(tag+': sync tab shows Drive card first, old cards still present',h.includes('همگام‌سازی با Google Drive')&&h.indexOf('Google Drive')<h.indexOf('سرور مرکزی حساب‌کده')&&h.includes('hksUrl')&&h.includes('syncMode')&&h.includes('syncToken'));
  ok(tag+': before connecting: connect button, setup guide, no sync controls',h.includes('gdConnect()')&&h.includes('راهنمای ساخت Client ID')&&!h.includes('gdSyncNow()'));

  /* دستگاه A: داده واقعی برنامه */
  A.run(`db.products.push({id:'p1',name:'کالای نمونه',price:1000,stock:5,unit:'عدد'});db.parties.push({id:'c1',name:'مشتری نمونه',type:'customer'});save();`);
  A.els['#gdCid']={value:CID};A.run('gdConnect()');
  ok(tag+': connect → Google sign-in → inspect runs and shows initial-setup choices',await until(()=>A.run('gdRemote!==null&&!gdBusy')));
  h=A.page();ok(tag+': after sign-in shows Gmail and initial upload button (Drive empty)',h.includes('me@gmail.com')&&h.includes('gdUpload(false)'));
  A.run('gdUpload(false)');ok(tag+': initial upload creates the Drive file',await until(()=>drv.file!==null&&!A.run('gdBusy')));
  ok(tag+': uploaded data is the real app database',drv.doc().data.products.some(p=>p.id==='p1')&&drv.doc().data.parties.some(p=>p.id==='c1'));
  h=A.page();ok(tag+': active state shows sync-now, disconnect and auto-sync checkbox',h.includes('gdSyncNow()')&&h.includes('gdDisconnect()')&&h.includes('checked'));

  /* دستگاه B: نصب تازه با همان جی‌میل */
  B.run("tab='sync'");B.els['#gdCid']={value:CID};B.run('gdConnect()');await until(()=>B.run('gdRemote!==null&&!gdBusy'));
  h=B.page();ok(tag+': fresh device sees existing Drive data and offers restore (not silent merge)',h.includes('gdRestore()')&&h.includes('gdUpload(true)')&&h.includes('نسخه 1'));
  B.run('gdRestore()');await until(()=>B.run('gd.status().active&&!gdBusy'));
  ok(tag+': restore brings the data to device B and downloads a safety backup first',B.run("db.products.some(function(p){return p.id=='p1'})")&&B.downloads.includes('hesabkade-backup-before-drive-restore.json'));

  /* تغییر در A → خودکار با save() زمان‌بندی می‌شود */
  const before=A.timers.length;
  A.run(`db.products.push({id:'p2',name:'کالای ۲',price:50,stock:1,unit:'عدد'});save();`);
  ok(tag+': save() schedules an automatic Drive sync (debounced)',A.timers.length>before&&A.timers.some(t=>t.ms===1800));
  A.run('gdAuto()');await until(()=>drv.doc().data.products.length===2);
  ok(tag+': automatic sync pushes the new product to Drive',drv.doc().data.products.length===2);
  B.run('gdAuto()');await until(()=>B.run('db.products.length')===2);
  ok(tag+': device B receives it automatically and keeps working',B.run('db.products.length')===2&&B.run('JSON.parse(localStorage.getItem(K)).products.length')===2);

  /* تغییرات مستقل → ادغام */
  A.run(`db.parties.push({id:'c2',name:'مشتری ۲',type:'customer'});save();`);B.run(`db.products.push({id:'p3',name:'کالای ۳',price:7,stock:2,unit:'عدد'});save();`);
  A.run('gdAuto()');await until(()=>drv.doc().data.parties.length===2);
  B.run('gdAuto()');await until(()=>B.run('db.parties.length')===2&&drv.doc().data.products.length===3);
  A.run('gdAuto()');await until(()=>A.run('db.products.length')===3);
  ok(tag+': independent changes on both devices are merged on both sides and on Drive',A.run('db.products.length')===3&&B.run('db.parties.length')===2&&drv.doc().data.parties.length===2&&drv.doc().data.products.length===3);

  /* تعارض واقعی → توقف و دکمه‌های تصمیم */
  A.run("db.products[0].price=111;save()");B.run("db.products[0].price=222;save()");
  A.run('gdAuto()');await until(()=>drv.doc().data.products[0].price===111);
  const remoteBefore=drv.file.content;B.run('gdAuto()');await until(()=>B.run('gd.status().conflict!==null'));
  h=(B.run("tab='sync'"),B.page());
  ok(tag+': real conflict stops sync, nothing overwritten, user sees both choices',drv.file.content===remoteBefore&&B.run('db.products[0].price')===222&&h.includes('تعارض واقعی')&&h.includes('نگه‌داشتن نسخه Drive')&&h.includes('نگه‌داشتن نسخه این دستگاه'));
  B.run('gdBar()');ok(tag+': conflict shows the bottom notice bar with a button back to the sync tab',!!B.els['#gdBar']&&B.els['#gdBar'].innerHTML.includes('تعارض')&&B.els['#gdBar'].innerHTML.includes("tab='sync'"));
  B.run('gdUpload(true)');await until(()=>drv.doc().data.products[0].price===222&&!B.run('gdBusy'));
  ok(tag+': choosing «keep this device» replaces Drive only after backing it up',drv.doc().data.products[0].price===222&&B.downloads.includes('hesabkade-drive-backup-before-replace.json')&&B.run('gd.status().conflict')===null);

  /* نشست منقضی و اتصال دوباره */
  const failA=loadApp(file,drv,'me@gmail.com',{clientId:CID,gisFail:true});
  failA.run("gd.connect().catch(function(){})");
  ok(tag+': popup blocked/closed during connect gives a clear error and does not mark the device connected',await until(()=>failA.run('!gdBusy'))&&failA.run('gd.status().connected')===false);

  /* قطع اتصال */
  A.run('gdDisconnect()');
  ok(tag+': disconnect keeps local data and the Drive file, and returns to the sign-in card',A.run('db.products.length')===3&&drv.file!==null&&A.page().includes('gdConnect()')&&drv.tokenRevoked===true);

  /* امنیت خروجی */
  A.run("gd._state().email='<img src=x onerror=alert(1)>';gd._state().connected=true");
  ok(tag+': email shown in the card is HTML-escaped',!A.page().includes('<img src=x'));
  ok(tag+': no password/token strings are rendered in the page',!/access_token|tok-me/.test(A.page()));
 }

 /* نسخه اندروید: اسکریپت ساخت باید Google Drive را نگه دارد تا افزونه بومی توکن بدهد */
 const buildScript=fs.readFileSync(path.join(root,'android/scripts/build-www.js'),'utf8');
 ok('Android build script preserves the Google Drive script tag',!buildScript.includes("h=h.replace(/<script src=\\\"hk-gdrive.js\\\"<\\\\/script>"));
 ok('Android build script copies hk-gdrive.js into www',buildScript.includes("path.join(path.dirname(src),'hk-gdrive.js')")&&buildScript.includes("path.join(www,'hk-gdrive.js')"));
 /* هماهنگی فایل‌ها */
 const sw=fs.readFileSync(path.join(root,'pwa/sw.js'),'utf8');
 ok('service worker caches hk-gdrive.js and uses a new cache version',sw.includes("'./hk-gdrive.js'")&&sw.includes('hesabkade-v5'));
 ok('Android mirror copies are identical to the PWA files',['index.html','sw.js','hk-gdrive.js','hk-sync.js'].every(f=>fs.readFileSync(path.join(root,'pwa',f),'utf8')===fs.readFileSync(path.join(root,'android/pwa-source',f),'utf8')));
 ok('Android build script retains and copies the Drive module',fs.readFileSync(path.join(root,'android/scripts/build-www.js'),'utf8').includes("path.join(www,'hk-gdrive.js')"));
 console.log(fails?'FAILURES '+fails:'ALL OK');process.exit(fails?1:0);
})().catch(e=>{console.log('FAIL exception '+(e&&e.stack||e));process.exit(1)});
