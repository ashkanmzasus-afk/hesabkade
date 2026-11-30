/* کلاینت همگام‌سازی حساب‌کده با سرور مرکزی (API مرحله ۶). بدون Last-Write-Wins: تعارض ثبت می‌شود و کاربر تصمیم می‌گیرد. */
(function(root){
'use strict';
var COLL=['products','parties','invoices','payments','cheques','orders','proformas','transfers','warehouses','accounts','journals'],ACC={warehouses:1,accounts:1,journals:1},KEY='hk_sync_v1',BATCH=100,PAGE=500;
function djb(s){var h=5381,i=s.length;while(i)h=(h*33)^s.charCodeAt(--i);return (h>>>0).toString(36)+s.length.toString(36)}
// داده مشتق‌شده (اسناد خودکار، حساب تفصیلی اشخاص، حساب‌های سیستمی) همگام نمی‌شود؛ هر دستگاه از روی داده اصلی خودش می‌سازد
function syncable(e,x){return e=='accounts'?!x.system:true}
function list(db,e,create){var o=ACC[e]?(create?(db.accounting=db.accounting||{}):db.accounting||{}):db;return create?(o[e]=o[e]||[]):(o[e]||[])}
function extract(db){var m={};COLL.forEach(function(e){list(db,e).forEach(function(x){if(syncable(e,x))m[e+'/'+x.id]={e:e,id:String(x.id),js:JSON.stringify(x)}})});
 var a=db.accounting||{};m['settings/company']={e:'settings',id:'company',js:JSON.stringify({name:db.name,tax:a.tax,blockNegative:a.blockNegative})};return m}
function safeUrl(u){u=String(u||'').trim().replace(/\/+$/,'');if(!/^https:\/\//i.test(u)&&!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(u))throw new Error('نشانی سرور باید با https:// شروع شود');return u}
function create(opt){
 var st=opt.storage,fetchF=opt.fetch||root.fetch.bind(root),uuid=opt.uuid||function(){return root.crypto.randomUUID()},now=opt.now||function(){return new Date().toISOString()};
 var S;try{S=JSON.parse(st.getItem(KEY)||'null')}catch(e){S=null}
 S=S||{url:'',token:'',role:'',email:'',pendingEmail:'',deviceId:'dev_'+uuid(),since:0,initialized:false,versions:{},known:{},queue:[],conflicts:[],rejected:[],lastSync:null,lastError:null};
 var busy=false;
 function persist(){st.setItem(KEY,JSON.stringify(S))}
 function status(){return {loggedIn:!!S.token,url:S.url,role:S.role,email:S.email,pendingEmail:S.pendingEmail,pending:S.queue.length,conflicts:S.conflicts.slice(),conflictResolutionPending:S.queue.some(function(o){return !!o.conflictResolution}),rejected:S.rejected.length,lastSync:S.lastSync,lastError:S.lastError,busy:busy}}
 async function http(method,path,body){var r=await fetchF(S.url+'/api/v1'+path,{method:method,headers:Object.assign({'Content-Type':'application/json'},S.token?{Authorization:'Bearer '+S.token}:{}),body:body?JSON.stringify(body):undefined});
  if(r.status===401&&S.token){S.token='';persist();throw new Error('نشست منقضی شد؛ دوباره وارد شوید (داده‌های ارسال‌نشده حفظ شده‌اند)')}
  if(!r.ok){var t='';try{t=(await r.json()).message||''}catch(e){}throw new Error('خطای سرور '+r.status+(t?': '+t:''))}return r.json()}
 async function requestCode(url,email){
  url=safeUrl(url);email=String(email||'').trim().toLowerCase();
  if(S.email&&S.url&&S.url!==url)throw new Error('تغییر نشانی سرور برای حساب متصل‌شده مجاز نیست؛ ابتدا از اطلاعات نسخه پشتیبان تهیه کنید');
  if(!/^[a-z0-9._%+-]+@gmail\.com$/.test(email))throw new Error('لطفاً نشانی معتبر Gmail وارد کنید');
  if(S.email&&S.email!==email)throw new Error('این دستگاه قبلاً به '+S.email+' متصل شده است. برای جلوگیری از انتقال ناخواسته اطلاعات، تغییر حساب از این دستگاه مجاز نیست.');
  S.url=url;persist();
  var r=await http('POST','/auth/request-code',{email:email});
  S.pendingEmail=email;persist();return r;
 }
 async function verifyCode(email,code){
  email=String(email||'').trim().toLowerCase();code=String(code||'').trim();
  if(email!==S.pendingEmail)throw new Error('ابتدا برای همین نشانی Gmail کد درخواست کنید');
  if(!S.email&&S.initialized)throw new Error('وضعیت همگام‌سازی نسخه قبلی روی این دستگاه وجود دارد. پیش از اتصال Gmail جدید، از اطلاعات پشتیبان بگیرید و وضعیت اتصال قبلی را بررسی کنید');
  if(!/^\d{6}$/.test(code))throw new Error('کد تأیید باید ۶ رقم باشد');
  var r=await http('POST','/auth/verify-code',{email:email,code:code,device_id:S.deviceId});
  if(S.email&&S.email!==email)throw new Error('حساب این دستگاه با نشانی دیگری ثبت شده است');
  S.token=r.token;S.role=r.role;S.email=email;S.pendingEmail='';S.lastError=null;persist();return status()
 }
 function logout(){S.token='';S.role='';persist()}
 function setLocal(db,e,id,data,del){
  if(e=='settings'){if(!del&&data){if(data.name!==undefined)db.name=data.name;db.accounting=db.accounting||{};if(data.tax!==undefined)db.accounting.tax=data.tax;if(data.blockNegative!==undefined)db.accounting.blockNegative=data.blockNegative}return}
  var L=list(db,e,true),i=L.findIndex(function(x){return String(x.id)===id});
  if(del){if(i>=0)L.splice(i,1);return}
  if(i>=0)L[i]=data;else L.push(data)}
 function localJs(db,e,id){var m=extract(db);var x=m[e+'/'+id];return x?x.js:null}
 function applyChange(db,c){var key=c.entity+'/'+c.entity_id;
  if(S.queue.some(function(o){return o.key===key})||S.conflicts.some(function(x){return x.op.key===key}))return false;   // تغییر محلی منتظر ارسال؛ تعارض در push مشخص می‌شود
  if(S.initialized&&c.version<=(S.versions[key]||0))return false;
  setLocal(db,c.entity,c.entity_id,c.data,c.deleted);
  S.versions[key]=c.version;if(c.deleted)delete S.known[key];else{var js=localJs(db,c.entity,c.entity_id);if(js!==null)S.known[key]=djb(js)}
  return true}
 function canonical(v){if(Array.isArray(v))return v.map(canonical);if(v&&typeof v==='object'){var o={};Object.keys(v).sort().forEach(function(k){o[k]=canonical(v[k])});return o}return v}
 function sameJson(a,b){try{return JSON.stringify(canonical(typeof a==='string'?JSON.parse(a):a))===JSON.stringify(canonical(typeof b==='string'?JSON.parse(b):b))}catch(e){return false}}
 async function pull(){var db=opt.getDb(),any=false,n,first=!S.initialized;
  do{var r=await http('GET','/sync/pull?since='+S.since+'&limit='+PAGE);n=r.changes.length;r.changes.forEach(function(c){
   if(first){
    var key=c.entity+'/'+c.entity_id,local=localJs(db,c.entity,c.entity_id);
    if(local!==null&&(!sameJson(local,c.data)||c.deleted)){
     if(!S.conflicts.some(function(x){return x.op.key===key}))S.conflicts.push({op:{op_id:uuid(),device_id:S.deviceId,entity:c.entity,entity_id:c.entity_id,key:key,op:'upsert',base_version:0,payload:local,tries:0},reason:'در اتصال اولیه، این رکورد هم در دستگاه و هم در سرور وجود دارد و متفاوت است؛ یکی را انتخاب کنید',serverVersion:c.version,serverData:c.data});
     S.versions[key]=c.version;return;
    }
    if(local!==null){S.versions[key]=c.version;S.known[key]=djb(local);return}
   }
   if(applyChange(db,c))any=true;
  });S.since=r.next;persist()}while(n>=PAGE);
  S.initialized=true;return any}
 function collect(db){var cur=extract(db),blocked={};S.conflicts.forEach(function(c){blocked[c.op.key]=1});
  function lastBase(key){var b=null;S.queue.forEach(function(o){if(o.key===key)b=o.base_version+1});return b===null?(S.versions[key]||0):b}
  Object.keys(cur).forEach(function(k){var x=cur[k],h=djb(x.js);if(blocked[k]||S.known[k]===h)return;
   S.queue.push({op_id:uuid(),device_id:S.deviceId,entity:x.e,entity_id:x.id,key:k,op:'upsert',base_version:lastBase(k),payload:x.js,tries:0});S.known[k]=h});
  Object.keys(S.known).forEach(function(k){if(cur[k]||blocked[k]||k.indexOf('settings/')===0)return;var p=k.split('/');
   S.queue.push({op_id:uuid(),device_id:S.deviceId,entity:p[0],entity_id:p.slice(1).join('/'),key:k,op:'delete',base_version:lastBase(k),payload:null,tries:0});delete S.known[k]})}
 async function push(){
  while(S.queue.length){var batch=S.queue.slice(0,BATCH);batch.forEach(function(o){o.tries++});persist();
   var r=await http('POST','/sync/push',{ops:batch.map(function(o){return {op_id:o.op_id,device_id:o.device_id,entity:o.entity,entity_id:o.entity_id,op:o.op,base_version:o.base_version,payload:o.payload}})});
   var res={};r.results.forEach(function(x){res[x.op_id]=x});var dead={};
   batch.forEach(function(o){var x=res[o.op_id];if(!x)return;
    if(dead[o.key]&&x.status==='applied')return;
    if(x.status==='applied'){S.versions[o.key]=x.version;S.queue=S.queue.filter(function(q){return q.op_id!==o.op_id})}
    else{S.queue=S.queue.filter(function(q){return q.op_id!==o.op_id});
     if(x.status==='conflict'){dead[o.key]=1;S.queue=S.queue.filter(function(q){return q.key!==o.key});S.conflicts.push({op:o,reason:x.reason||'تعارض',serverVersion:x.version,at:now()})}
     else if(o.conflictResolution){S.conflicts.push({op:o,reason:x.reason||'ارسال اصلاحیه پذیرفته نشد',serverVersion:x.version||S.versions[o.key]||0,at:now()})}else S.rejected.push({op:o,reason:x.reason||'رد شد',at:now()})}});
   persist();if(!batch.some(function(o){return res[o.op_id]}))throw new Error('پاسخ نامعتبر از سرور')}}
 async function sync(){if(busy)return status();if(!S.token)throw new Error('ابتدا وارد شوید');busy=true;S.lastError=null;
  try{var db=opt.getDb();if(S.initialized){collect(db);persist()}   // تغییر محلی ارسال‌نشده هرگز با داده سرور بازنویسی نمی‌شود
  if(await pull())opt.onApplied&&opt.onApplied();db=opt.getDb();collect(db);persist();await push();if(await pull())opt.onApplied&&opt.onApplied();S.lastSync=now()}
  catch(e){S.lastError=String(e.message||e)}finally{busy=false;persist()}return status()}
 async function updateConflict(opId,data){var c=S.conflicts.find(function(x){return x.op.op_id===opId});if(!c)throw new Error('تعارض موردنظر پیدا نشد');if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('اطلاعات اصلاح‌شده باید یک شیء JSON باشد');if(c.op.entity!=='settings'&&String(data.id)!==String(c.op.entity_id))throw new Error('شناسه رکورد قابل تغییر نیست و باید برابر شناسه تعارض باشد');setLocal(opt.getDb(),c.op.entity,c.op.entity_id,data,false);S.known[c.op.key]=djb(JSON.stringify(data));c.op.op='upsert';c.op.payload=JSON.stringify(data);persist();opt.onApplied&&opt.onApplied();return true}
 async function resolve(opId,choice){var i=S.conflicts.findIndex(function(c){return c.op.op_id===opId});if(i<0)return;var c=S.conflicts[i],db=opt.getDb(),key=c.op.key;
  if(choice==='server'){var since=0,found=null,n;do{var r=await http('GET','/sync/pull?since='+since+'&limit='+PAGE);n=r.changes.length;r.changes.forEach(function(x){if(x.entity+'/'+x.entity_id===key)found=x});since=r.next}while(n>=PAGE);
   S.conflicts.splice(i,1);S.queue=S.queue.filter(function(q){return q.key!==key});
   if(found){setLocal(db,found.entity,found.entity_id,found.data,found.deleted);S.versions[key]=found.version;if(found.deleted)delete S.known[key];else S.known[key]=djb(localJs(db,found.entity,found.entity_id))}
   else{setLocal(db,c.op.entity,c.op.entity_id,null,true);delete S.known[key]}
   opt.onApplied&&opt.onApplied();persist();
   try{await http('POST','/sync/conflicts/resolve',{op_id:c.op.op_id})}catch(e){S.lastError='نسخه سرور روی دستگاه نگه داشته شد؛ ثبت نهایی رفع تعارض در سرور در همگام‌سازی بعدی نیازمند بررسی است';persist()}
  }
  else{var js=localJs(db,c.op.entity,c.op.entity_id);S.conflicts.splice(i,1);S.versions[key]=c.serverVersion;   // نسخه من، روی پایه نسخه فعلی سرور
   if(js!==null){S.queue.push({op_id:uuid(),device_id:S.deviceId,entity:c.op.entity,entity_id:c.op.entity_id,key:key,op:'upsert',base_version:c.serverVersion,payload:js,tries:0,conflictResolution:true});S.known[key]=djb(js)}
   else{S.queue.push({op_id:uuid(),device_id:S.deviceId,entity:c.op.entity,entity_id:c.op.entity_id,key:key,op:'delete',base_version:c.serverVersion,payload:null,tries:0,conflictResolution:true});delete S.known[key]}}
  persist()}
 return {requestCode:requestCode,verifyCode:verifyCode,logout:logout,sync:sync,resolve:resolve,updateConflict:updateConflict,status:status,extract:extract,_state:function(){return S}}
}
var API={create:create,extract:extract,djb:djb};
if(typeof module!=='undefined')module.exports=API;else root.HKSync=API;
})(typeof window!=='undefined'?window:globalThis);
