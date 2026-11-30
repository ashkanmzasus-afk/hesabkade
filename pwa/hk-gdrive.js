/* همگام‌سازی حساب‌کده با Google Drive (پوشه پنهان برنامه: appDataFolder)
   - فقط به فضای اختصاصی همین برنامه در Drive دسترسی می‌گیرد (scope: drive.appdata) و به فایل‌های دیگر دسترسی ندارد.
   - از همان ادغام سه‌طرفه برنامه (syncMerge3) استفاده می‌کند؛ بدون Last-Write-Wins. تعارض واقعی ثبت می‌شود و چیزی بازنویسی نمی‌شود.
   - همه دستگاه‌ها باید با «یک جی‌میل» و «یک Client ID یکسان» وارد شوند، چون پوشه پنهان Drive به ازای هر Client ID جداست. */
(function(root){
'use strict';
var FILE='hesabkade-sync.json',FMT='hesabkade-drive-v1';
var SCOPE_DRIVE='https://www.googleapis.com/auth/drive.appdata',SCOPE='https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/userinfo.email';
var API='https://www.googleapis.com/drive/v3',UP='https://www.googleapis.com/upload/drive/v3';
var KEY='hesabkade_gdrive_v1',TKEY='hesabkade_gdrive_token_v1';
var CID_RE=/^[0-9]+-[a-z0-9_]+\.apps\.googleusercontent\.com$/i;

function err(msg,code,status){var e=new Error(msg);if(code)e.code=code;if(status)e.status=status;return e}
function clone(v){return v===undefined?undefined:JSON.parse(JSON.stringify(v))}
function equal(a,b){return JSON.stringify(a)===JSON.stringify(b)}

function create(opt){
 opt=opt||{};
 var storage=opt.storage||{getItem:function(){return null},setItem:function(){},removeItem:function(){}};
 var fetchF=opt.fetch||function(){return root.fetch.apply(root,arguments)};
 var now=opt.now||function(){return Date.now()};
 var uuid=opt.uuid||function(){return now().toString(36)+Math.random().toString(36).slice(2,10)};
 var merge3=opt.merge3;if(typeof merge3!=='function')throw new Error('merge3 لازم است');
 var online=opt.isOnline||function(){return true};
 var busy=false,S,T=null;

 function load(k){try{return JSON.parse(storage.getItem(k)||'null')}catch(e){return null}}
 S=Object.assign({clientId:'',connected:false,email:'',fileId:'',fileVersion:'',revision:0,lastSnapshot:null,autoSync:true,lastSync:null,lastError:null,needsReconnect:false,conflict:null},load(KEY)||{});
 T=load(TKEY);if(T&&!(T.access_token&&T.expires_at))T=null;
 function persist(){try{storage.setItem(KEY,JSON.stringify(S))}catch(e){}}
 function persistToken(){try{if(T)storage.setItem(TKEY,JSON.stringify(T));else if(storage.removeItem)storage.removeItem(TKEY);else storage.setItem(TKEY,'null')}catch(e){}}
 function clientId(){return (S.clientId||opt.defaultClientId||'').trim()}
 function tokenValid(){return !!(T&&T.expires_at-60000>now())}

 /* ---------- ورود با Google (Google Identity Services) ---------- */
 function loadGis(){return new Promise(function(res,rej){
  if(root.google&&root.google.accounts&&root.google.accounts.oauth2)return res();
  var d=root.document;if(!d)return rej(err('محیط مرورگر در دسترس نیست','env'));
  var s=d.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;
  s.onload=function(){res()};s.onerror=function(){rej(err('بارگذاری سرویس ورود گوگل ممکن نشد. اینترنت یا فیلترشکن را بررسی کنید.','gis'))};
  d.head.appendChild(s)})}
 function nativeAndroid(){try{return !!(root.Capacitor&&root.Capacitor.isNativePlatform&&root.Capacitor.isNativePlatform()&&root.Capacitor.getPlatform&&root.Capacitor.getPlatform()==='android')}catch(e){return false}}
 var nativeLoginInit=null;
 function normalizeNativeToken(response){
  var result=response&&response.result||{},access=result.accessToken||{};
  var token=typeof access==='string'?access:access.token;
  if(!token)return null;
  var seconds=Number(result.expiresIn||result.expires_in||0);
  if(!seconds&&access.expires){var expiry=Date.parse(access.expires);if(isFinite(expiry))seconds=Math.max(60,Math.floor((expiry-now())/1000))}
  return {access_token:token,expires_in:seconds||3600};
 }
 async function nativeGoogleToken(interactive){
  var cap=root.Capacitor,plugin=cap&&cap.Plugins&&cap.Plugins.SocialLogin;
  if(!plugin)throw err('افزونه ورود امن گوگل در نسخه اندروید نصب نشده است. پروژه را با npm run android:sync همگام‌سازی و APK را دوباره بسازید.','native-plugin');
  var cid=clientId();if(!cid)throw err('ابتدا شناسه Client ID گوگل را وارد کنید.','noclient');
  if(!nativeLoginInit)nativeLoginInit=Promise.resolve(plugin.initialize({google:{webClientId:cid}}));
  try{await nativeLoginInit}catch(e){nativeLoginInit=null;throw e}
  if(!interactive){
   if(plugin.refresh){try{var refreshed=normalizeNativeToken(await plugin.refresh({provider:'google'}));if(refreshed)return refreshed}catch(e){}}
   throw err('نشست گوگل منقضی شده است؛ برای ادامه همگام‌سازی، دوباره از داخل برنامه به Google Drive متصل شوید.','reconnect');
  }
  var response=await plugin.login({provider:'google',options:{scopes:[SCOPE_DRIVE,'https://www.googleapis.com/auth/userinfo.email'],filterByAuthorizedAccounts:false}});
  var token=normalizeNativeToken(response);
  if(!token)throw err('گوگل ورود را انجام داد، اما مجوز دسترسی به Google Drive صادر نشد. دوباره تلاش کنید و دسترسی را تأیید کنید.','scope');
  return token;
 }
 function gisToken(interactive,prompt){return loadGis().then(function(){return new Promise(function(res,rej){
  var o2=root.google.accounts.oauth2,timer=null;
  var client=o2.initTokenClient({client_id:clientId(),scope:SCOPE,
   callback:function(r){clearTimeout(timer);if(r&&r.error)return rej(err('ورود به Google انجام نشد: '+(r.error_description||r.error),interactive?'denied':'reconnect'));
    if(o2.hasGrantedAllScopes&&!o2.hasGrantedAllScopes(r,SCOPE_DRIVE))return rej(err('دسترسی به فضای برنامه در Drive تأیید نشد. هنگام ورود، تیک دسترسی به Google Drive را فعال بگذارید.','scope'));
    res(r)},
   error_callback:function(e){clearTimeout(timer);rej(err(interactive?'پنجره ورود گوگل بسته شد یا باز نشد. مسدودسازی پنجره‌های بازشو را بررسی کنید.':'نشست گوگل منقضی شده است.',interactive?'denied':'reconnect'))}});
  if(!interactive)timer=setTimeout(function(){rej(err('نشست گوگل منقضی شده است.','reconnect'))},20000);
  client.requestAccessToken({prompt:prompt===undefined?'':prompt})})})}
 var tokenProvider=opt.getToken||function(interactive,prompt){return nativeAndroid()?nativeGoogleToken(interactive):gisToken(interactive,prompt)};

 async function userEmail(tok){
  try{var r=await fetchF('https://www.googleapis.com/oauth2/v3/userinfo',{headers:{Authorization:'Bearer '+tok},cache:'no-store'});
   if(!r.ok)return '';var j=await r.json();return String(j.email||'')}catch(e){return ''}}

 async function ensureToken(interactive,prompt){
  if(tokenValid())return T.access_token;
  if(!clientId())throw err('ابتدا شناسه Client ID گوگل را وارد کنید.','noclient');
  if(!interactive&&(S.needsReconnect||!S.connected))throw err('برای ادامه همگام‌سازی، دوباره به Google متصل شوید.','reconnect');
  var r;
  try{r=await tokenProvider(!!interactive,prompt)}
  catch(e){if(!interactive||e.code==='reconnect'){S.needsReconnect=true;persist();if(!e.code||e.code!=='reconnect')e.code='reconnect'}throw e}
  var tok=r.access_token,email=await userEmail(tok);
  if(S.email&&email&&S.email.toLowerCase()!==email.toLowerCase()){
   S.needsReconnect=true;persist();
   throw err('با جی‌میل دیگری وارد شدید ('+email+'). این دستگاه با '+S.email+' متصل شده است. برای تغییر حساب، ابتدا «قطع اتصال» را بزنید.','account')}
  T={access_token:tok,expires_at:now()+(Number(r.expires_in)||3600)*1000};persistToken();
  S.connected=true;S.needsReconnect=false;if(email)S.email=email;persist();
  return tok}

 /* ---------- فراخوانی Drive ---------- */
 function faHttp(status,j){
  var reason=j&&j.error&&((j.error.errors&&j.error.errors[0]&&j.error.errors[0].reason)||j.error.status)||'';
  if(status===401)return 'نشست گوگل منقضی شده است؛ دوباره متصل شوید.';
  if(reason==='accessNotConfigured'||/has not been used|is disabled/i.test((j&&j.error&&j.error.message)||''))return 'Google Drive API در پروژه گوگل شما فعال نیست. در Google Cloud Console آن را Enable کنید.';
  if(status===403&&/rateLimit|quota/i.test(reason))return 'سقف درخواست گوگل پر شده است؛ چند دقیقه بعد دوباره تلاش می‌شود.';
  if(status===403)return 'دسترسی به Drive رد شد. دوباره وارد شوید و دسترسی Drive را تأیید کنید.';
  if(status===404)return 'فایل در Drive پیدا نشد.';
  if(status===429||status>=500)return 'سرویس Google موقتاً در دسترس نیست؛ بعداً دوباره تلاش می‌شود.';
  return 'خطای Drive ('+status+')'}
 async function drive(method,url,body,headers){
  for(var tries=0;tries<2;tries++){
   var tok=await ensureToken(false);
   var h=Object.assign({Authorization:'Bearer '+tok},headers||{});
   var r;try{r=await fetchF(url,{method:method,headers:h,body:body,cache:'no-store'})}catch(e){throw err('ارتباط با Google برقرار نشد. اینترنت را بررسی کنید.','network')}
   if(r.status===401&&tries===0){T=null;persistToken();continue}
   if(!r.ok){var j=await r.json().catch(function(){return {}});throw err(faHttp(r.status,j),'http',r.status)}
   return r}
  throw err(faHttp(401),'reconnect',401)}
 async function findFile(){
  var q=encodeURIComponent("name='"+FILE+"' and trashed=false");
  var r=await drive('GET',API+'/files?spaces=appDataFolder&q='+q+'&orderBy=createdTime&pageSize=10&fields='+encodeURIComponent('files(id,version,modifiedTime)'));
  var j=await r.json(),f=(j.files||[])[0];return f?{id:f.id,version:String(f.version),modifiedTime:f.modifiedTime}:null}
 async function getMeta(id){
  var r=await drive('GET',API+'/files/'+encodeURIComponent(id)+'?fields='+encodeURIComponent('id,version,trashed'));
  var j=await r.json();if(j.trashed)throw err('فایل همگام‌سازی در Drive به سطل زباله رفته است.','missing');return {id:j.id,version:String(j.version)}}
 async function download(id){
  var r=await drive('GET',API+'/files/'+encodeURIComponent(id)+'?alt=media');
  var j;try{j=await r.json()}catch(e){throw err('فایل همگام‌سازی در Drive خراب است؛ چیزی بازنویسی نشد.','format')}
  if(!j||j.format!==FMT||!j.data||typeof j.data!=='object'||Array.isArray(j.data))throw err('ساختار فایل Drive شناخته‌شده نیست؛ چیزی بازنویسی نشد.','format');
  return j}
 function mkDoc(revision,data){return {format:FMT,app:'hesabkade',revision:revision,write_id:uuid(),device_id:opt.deviceId?opt.deviceId():'',updated_at:new Date(now()).toISOString(),data:data}}
 async function createFile(doc){
  var b='hk'+uuid().replace(/[^a-z0-9]/gi,''),meta=JSON.stringify({name:FILE,parents:['appDataFolder'],mimeType:'application/json'});
  var body='--'+b+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+meta+'\r\n--'+b+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(doc)+'\r\n--'+b+'--';
  var r=await drive('POST',UP+'/files?uploadType=multipart&fields='+encodeURIComponent('id,version'),body,{'Content-Type':'multipart/related; boundary='+b});
  var j=await r.json();return {id:j.id,version:String(j.version)}}
 /* نوشتن با دو کنترل: نسخه فایل پیش از نوشتن، و خواندن مجدد بعد از نوشتن (write_id). Drive شرط If-Match ندارد. */
 async function writeFile(meta,data,revision){
  var cur=await getMeta(meta.id);
  if(cur.version!==meta.version)return {race:true};
  var doc=mkDoc(revision,data);
  var r=await drive('PATCH',UP+'/files/'+encodeURIComponent(meta.id)+'?uploadType=media&fields='+encodeURIComponent('id,version'),JSON.stringify(doc),{'Content-Type':'application/json; charset=UTF-8'});
  var j=await r.json(),back=await download(meta.id);
  if(back.write_id!==doc.write_id)return {race:true};
  return {version:String(j.version),revision:revision}}

 /* ---------- منطق همگام‌سازی ---------- */
 function setBase(data,version,revision,fileId){S.lastSnapshot=JSON.stringify(data);S.fileVersion=String(version);S.revision=revision;if(fileId)S.fileId=fileId;S.conflict=null;persist()}
 function rebase(startLocal,target){
  var cur=opt.getDb();
  if(equal(cur,startLocal))return {data:clone(target),conflicts:[]};
  var m=merge3(startLocal,clone(cur),target);return {data:m.data,conflicts:m.conflicts}}
 function noteConflict(base,local,remote,paths,version){
  var sig=String(version)+'|'+paths.join('|');
  if(!S.conflict||S.conflict.sig!==sig){S.conflict={sig:sig,at:new Date(now()).toISOString(),paths:paths.slice(0,30),total:paths.length};persist();
   if(opt.onConflict)opt.onConflict(base,local,remote,paths)}}
 async function cycle(){
  for(var attempt=0;attempt<4;attempt++){
   var startLocal=clone(opt.getDb()),base=JSON.parse(S.lastSnapshot),meta=await findFile();
   if(!meta)throw err('فایل همگام‌سازی در Drive پیدا نشد (ممکن است حذف شده یا با جی‌میل دیگری وارد شده باشید). برای ساخت دوباره، از بخش اتصال، «ثبت اطلاعات این دستگاه روی Drive» را بزنید.','missing');
   S.fileId=meta.id;
   var changed=!equal(startLocal,base);
   if(meta.version===S.fileVersion){
    if(!changed){return {state:'uptodate'}}
    var w=await writeFile(meta,startLocal,S.revision+1);if(w.race)continue;
    setBase(startLocal,w.version,w.revision,meta.id);return {state:'pushed'}}
   var remote=await download(meta.id),target,needWrite=false;
   if(!changed)target=remote.data;
   else{
    var m=merge3(base,startLocal,remote.data);
    if(m.conflicts.length){noteConflict(base,startLocal,remote.data,m.conflicts,meta.version);return {state:'conflict',paths:m.conflicts}}
    target=m.data;needWrite=!equal(target,remote.data)}
   var version=meta.version,revision=Number(remote.revision)||0;
   if(needWrite){var w2=await writeFile(meta,target,revision+1);if(w2.race)continue;version=w2.version;revision=w2.revision}
   var rb=rebase(startLocal,target);
   if(!equal(rb.data,opt.getDb())&&opt.setDb)opt.setDb(rb.data);
   setBase(target,version,revision,meta.id);
   if(rb.conflicts.length)noteConflict(startLocal,opt.getDb(),target,rb.conflicts,version);
   if(opt.onApplied)opt.onApplied();
   return {state:needWrite?'merged':'pulled',conflicts:rb.conflicts}}
  throw err('فایل Drive هم‌زمان توسط دستگاه دیگری تغییر می‌کند؛ کمی بعد دوباره تلاش می‌شود.','race')}

 async function guarded(interactive,prompt,fn){
  if(busy)return {state:'busy'};
  busy=true;S.lastError=null;
  try{await ensureToken(!!interactive,prompt);var r=await fn();S.lastSync=now();persist();return r}
  catch(e){S.lastError=e.message;if(e.code==='reconnect')S.needsReconnect=true;persist();throw e}
  finally{busy=false}}

 /* ---------- واسط عمومی ---------- */
 function status(){return {clientId:clientId(),hasClientId:!!clientId(),clientIdValid:CID_RE.test(clientId()),connected:!!S.connected,email:S.email,tokenValid:tokenValid(),needsReconnect:!!S.needsReconnect&&!tokenValid(),
  active:!!(S.connected&&S.lastSnapshot!==null),needsInitial:!!(S.connected&&S.lastSnapshot===null),revision:S.revision,lastSync:S.lastSync,lastError:S.lastError,autoSync:S.autoSync!==false,conflict:S.conflict,busy:busy}}
 function setClientId(id){id=String(id||'').trim();if(id&&!CID_RE.test(id))throw err('شناسه Client ID معتبر نیست. نمونه درست: 1234-abcd.apps.googleusercontent.com','clientid');
  if(id!==S.clientId){var wasConnected=S.connected;S.clientId=id;nativeLoginInit=null;if(wasConnected){hardReset()}else persist()}return status()}
 function hardReset(){S.connected=false;S.email='';S.fileId='';S.fileVersion='';S.revision=0;S.lastSnapshot=null;S.lastError=null;S.needsReconnect=false;S.conflict=null;T=null;persistToken();persist()}
 function setAuto(v){S.autoSync=!!v;persist()}
 async function connect(o){o=o||{};if(busy)return status();busy=true;S.lastError=null;
  try{T=null;await ensureToken(true,o.selectAccount===false?'':'select_account');return status()}
  catch(e){S.lastError=e.message;persist();throw e}finally{busy=false}}
 /* بررسی وضعیت فایل روی Drive بدون تغییر دادن چیزی */
 async function inspect(){
  return guarded(true,'',async function(){var meta=await findFile();if(!meta)return {state:'inspected',exists:false};
   var d=await download(meta.id);return {state:'inspected',exists:true,revision:Number(d.revision)||0,updatedAt:d.updated_at||meta.modifiedTime,deviceId:d.device_id||''}})}
 /* ثبت اطلاعات این دستگاه روی Drive. اگر فایل هست، فقط با replace:true جایگزین می‌شود. */
 async function upload(o){o=o||{};
  return guarded(true,'',async function(){
   var local=clone(opt.getDb()),meta=await findFile();
   if(!meta){var c=await createFile(mkDoc(1,local));setBase(local,c.version,1,c.id);return {state:'created'}}
   if(!o.replace)throw err('در Drive از قبل اطلاعات هست. برای جلوگیری از حذف داده، ابتدا «دریافت از Drive» را انجام دهید یا جایگزینی را صریحاً تأیید کنید.','exists');
   var cur=await download(meta.id),w=await writeFile(meta,local,(Number(cur.revision)||0)+1);
   if(w.race)throw err('هم‌زمان دستگاه دیگری فایل را تغییر داد؛ دوباره تلاش کنید.','race');
   setBase(local,w.version,w.revision,meta.id);return {state:'replaced'}})}
 /* نسخه خام فایل Drive برای پشتیبان‌گیری پیش از جایگزینی */
 async function fetchRemote(){return guarded(true,'',async function(){var meta=await findFile();if(!meta)return {state:'fetched',exists:false};return {state:'fetched',exists:true,doc:await download(meta.id)}})}
 /* دریافت: اطلاعات این دستگاه با اطلاعات Drive جایگزین می‌شود (پشتیبان‌گیری را برنامه پیش از فراخوانی انجام می‌دهد) */
 async function restore(){
  return guarded(true,'',async function(){
   var meta=await findFile();if(!meta)throw err('فایلی در Drive وجود ندارد.','missing');
   var d=await download(meta.id);
   if(opt.replaceLocal)opt.replaceLocal(clone(d.data));
   setBase(d.data,meta.version,Number(d.revision)||0,meta.id);
   if(opt.onApplied)opt.onApplied();
   return {state:'restored',revision:Number(d.revision)||0}})}
 async function sync(o){
  o=o||{};
  if(S.lastSnapshot===null)throw err('اتصال اولیه انجام نشده است.','noinit');
  if(!online())return {state:'offline'};
  return guarded(!!o.interactive,'',cycle)}
 function disconnect(){var tok=T&&T.access_token;
  try{if(tok&&root.google&&root.google.accounts&&root.google.accounts.oauth2&&root.google.accounts.oauth2.revoke)root.google.accounts.oauth2.revoke(tok,function(){})}catch(e){}
  try{var p=root.Capacitor&&root.Capacitor.Plugins&&root.Capacitor.Plugins.SocialLogin;if(nativeAndroid()&&p&&p.logout)p.logout({provider:'google'}).catch(function(){})}catch(e){}
  nativeLoginInit=null;hardReset();return status()}
 function resolveConflictCleared(){S.conflict=null;persist()}
 return {status:status,preload:function(){return nativeAndroid()?Promise.resolve():loadGis().catch(function(){})},setClientId:setClientId,setAuto:setAuto,connect:connect,inspect:inspect,upload:upload,fetchRemote:fetchRemote,restore:restore,sync:sync,disconnect:disconnect,clearConflict:resolveConflictCleared,_state:function(){return S},_token:function(){return T}}
}
var EXPORTS={create:create,FILE:FILE,FORMAT:FMT,SCOPE:SCOPE,CLIENT_ID_RE:CID_RE};
if(typeof module!=='undefined')module.exports=EXPORTS;else root.HKDrive=EXPORTS;
})(typeof window!=='undefined'?window:globalThis);
