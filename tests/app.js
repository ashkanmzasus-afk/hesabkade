
try{['hesabkade_gdrive_v1','hesabkade_gdrive_token_v1'].forEach(function(k){localStorage.removeItem(k)})}catch(e){}
var K='anbar_db_v1',tab='dash',ed=null,kp='',journalFrom='',journalTo='',trialFrom='',trialTo='';
var db={name:'حساب‌کده',products:[],parties:[],invoices:[],payments:[]};
var SYNC_KEY='hesabkade_lan_sync_v1',syncCfg={host:'',token:'',mode:'lan',deviceId:'',revision:null,lastSnapshot:null,autoSync:true};
try{var sc=JSON.parse(localStorage.getItem(SYNC_KEY)||'null');if(sc)syncCfg=Object.assign(syncCfg,sc)}catch(e){}
if(!syncCfg.deviceId){syncCfg.deviceId='device_'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);localStorage.setItem(SYNC_KEY,JSON.stringify(syncCfg))}
var syncAutoTimer=null;
function save(){try{postAuto()}catch(e){console.error('postAuto',e)}try{localStorage.setItem(K,JSON.stringify(db));scheduleAutoSync()}catch(e){alert('فضای ذخیره‌سازی دستگاه کافی نیست؛ فوراً پشتیبان بگیرید.')}}
function scheduleAutoSync(){if(!syncCfg||syncCfg.autoSync===false||!syncCfg.host||!syncCfg.token)return;clearTimeout(syncAutoTimer);syncAutoTimer=setTimeout(syncAutoRun,1800)}
function syncAutoStatus(msg,kind){var el=document.getElementById('syncState');if(el){el.innerHTML='<b class="'+(kind==='bad'?'out':'in')+'">'+esc(msg)+'</b>';}}
function syncClone(v){return v===undefined?undefined:JSON.parse(JSON.stringify(v))}
function syncEqual(a,b){return JSON.stringify(a)===JSON.stringify(b)}
function syncIsObj(v){return v!==null&&typeof v==='object'&&!Array.isArray(v)}
function syncMerge3(base,local,remote){
 var conflicts=[];
 function merge(b,l,r,path){
  if(syncEqual(l,r))return syncClone(l);
  if(syncEqual(l,b))return syncClone(r);
  if(syncEqual(r,b))return syncClone(l);
  if(syncIsObj(b)&&syncIsObj(l)&&syncIsObj(r)){
   var out={},keys=new Set(Object.keys(b).concat(Object.keys(l),Object.keys(r)));
   keys.forEach(function(k){var hb=Object.prototype.hasOwnProperty.call(b,k),hl=Object.prototype.hasOwnProperty.call(l,k),hr=Object.prototype.hasOwnProperty.call(r,k),v;
    if(!hl||!hr){if(hb){conflicts.push(path+'.'+k+' (حذف در یک دستگاه)');v=hl?l[k]:r[k];}else v=hl?l[k]:r[k];}
    else v=merge(hb?b[k]:undefined,l[k],r[k],path+'.'+k);
    if(v!==undefined)out[k]=v;
   });return out;
  }
  if(Array.isArray(b)&&Array.isArray(l)&&Array.isArray(r)){
   var keyed=b.concat(l,r).every(function(x){return syncIsObj(x)&&x.id!==undefined&&x.id!==null;});
   if(!keyed){conflicts.push(path+' (فهرست بدون شناسه یکتا)');return syncClone(l)}
   var bm=new Map(b.map(function(x){return[String(x.id),x]})),lm=new Map(l.map(function(x){return[String(x.id),x]})),rm=new Map(r.map(function(x){return[String(x.id),x]})),ids=Array.from(new Set(Array.from(bm.keys()).concat(Array.from(lm.keys()),Array.from(rm.keys())))),out=[];
   ids.forEach(function(id){var hb=bm.has(id),hl=lm.has(id),hr=rm.has(id),v;
    if(!hl||!hr){if(hb){conflicts.push(path+'['+id+'] (حذف رکورد؛ حذف خودکار اسناد ممنوع است)');v=hl?lm.get(id):rm.get(id);}else v=hl?lm.get(id):rm.get(id);}
    else v=merge(hb?bm.get(id):undefined,lm.get(id),rm.get(id),path+'['+id+']');
    if(v!==undefined)out.push(v);
   });return out;
  }
  conflicts.push(path+' (تغییر هم‌زمان یک مقدار)');return syncClone(l);
 }
 var result=merge(base,local,remote,'db');return {data:result,conflicts:conflicts};
}
function syncRememberConflict(base,local,remote,conflicts){
 var key='hesabkade_sync_conflicts_v1',arr=[];try{arr=JSON.parse(localStorage.getItem(key)||'[]')}catch(e){}
 arr.push({id:'conf_'+Date.now()+'_'+Math.random().toString(36).slice(2,7),at:new Date().toISOString(),device:syncDevice(),paths:conflicts,base:base,local:local,remote:remote});
 try{localStorage.setItem(key,JSON.stringify(arr.slice(-20)))}catch(e){}
}
async function syncAutoRun(){
 if(!syncCfg.autoSync||!syncCfg.host||!syncCfg.token||!navigator.onLine||syncBusy)return;
 if(syncCfg.revision===null||syncCfg.lastSnapshot===null)return;
 syncBusy=true;
 try{await syncReconcile(false);}catch(e){syncAutoStatus('همگام‌سازی خودکار ناموفق: '+e.message,'bad');}finally{syncBusy=false;}
}
var syncBusy=false;
async function syncReconcile(manual){
 var base=JSON.parse(syncCfg.lastSnapshot),local=syncClone(db),attempt=0;
 while(attempt++<4){
  var remote=await syncApi('/api/snapshot');
  if(remote.revision===syncCfg.revision){
   if(syncEqual(local,base)){syncAutoStatus('اطلاعات به‌روز است؛ نسخه '+remote.revision,'ok');return;}
   var put=await syncApi('/api/snapshot',{method:'PUT',body:JSON.stringify({base_revision:remote.revision,device_id:syncDevice(),data:local})});
   db=local;save();syncCfg.revision=put.revision;syncCfg.lastSnapshot=JSON.stringify(db);saveSyncCfg();syncAutoStatus('تغییرات این دستگاه ارسال شد؛ نسخه '+put.revision,'ok');render();return;
  }
  if(!remote.data){throw new Error('نسخه میزبان خالی است؛ ابتدا اتصال اولیه را انجام دهید.')}
  if(syncEqual(local,base)){db=syncClone(remote.data);save();syncCfg.revision=remote.revision;syncCfg.lastSnapshot=JSON.stringify(db);saveSyncCfg();syncAutoStatus('تغییرات میزبان دریافت و روی این دستگاه اعمال شد. نسخه '+remote.revision,'ok');render();return;}
  var merged=syncMerge3(base,local,remote.data);
  if(merged.conflicts.length){syncRememberConflict(base,local,remote.data,merged.conflicts);syncAutoStatus('تعارض واقعی در '+merged.conflicts.length+' مورد ثبت شد؛ هیچ نسخه‌ای بازنویسی نشد. از هر دو دستگاه پشتیبان بگیرید و تعارض‌ها بررسی شوند.','bad');if(manual)alert('تعارض‌ها ذخیره شدند و هیچ داده‌ای حذف یا بازنویسی نشد. مسیرها: '+merged.conflicts.slice(0,8).join('، '));return;}
  local=merged.data;
  try{
   var put2=await syncApi('/api/snapshot',{method:'PUT',body:JSON.stringify({base_revision:remote.revision,device_id:syncDevice(),data:local})});
   db=local;save();syncCfg.revision=put2.revision;syncCfg.lastSnapshot=JSON.stringify(db);saveSyncCfg();syncAutoStatus('ادغام هوشمند انجام شد؛ تغییرات هر دو دستگاه حفظ شد. نسخه '+put2.revision,'ok');render();return;
  }catch(e){if(e.status===409&&attempt<4)continue;throw e;}
 }
 throw new Error('سرور هم‌زمان تغییر می‌کند؛ دوباره تلاش کنید.');
}
function syncSetMode(){syncCfg.mode='lan';saveSyncCfg()}
function saveSyncCfg(){try{localStorage.setItem(SYNC_KEY,JSON.stringify(syncCfg))}catch(e){}}
function syncApi(path,opts){opts=opts||{};opts.headers=Object.assign({'Authorization':'Bearer '+syncCfg.token,'Content-Type':'application/json'},opts.headers||{});return fetch((syncCfg.host||location.origin).replace(/\/$/,'')+path,opts).then(async function(r){var j=await r.json().catch(function(){return {}});if(!r.ok){var e=new Error(j.message||('خطای ارتباط: '+r.status));e.status=r.status;e.payload=j;throw e}return j})}
function syncConfigFromUI(){var h=$('#syncHost'),t=$('#syncToken');if(h)syncCfg.host=h.value.trim().replace(/\/$/,'');if(t)syncCfg.token=t.value.trim();saveSyncCfg()}
function syncDevice(){return syncCfg.deviceId}
function syncDownloadBackup(data,name){var blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name||'hesabkade-before-sync.json';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url)},1500)}
function syncReplaceLocal(data){if(!data||typeof data!=='object'||!Array.isArray(data.products)||!Array.isArray(data.invoices))throw new Error('ساختار پشتیبان میزبان معتبر نیست.');db=data;initAccounting();save();render()}
function syncShowConflicts(){var a=[];try{a=JSON.parse(localStorage.getItem('hesabkade_sync_conflicts_v1')||'[]')}catch(e){}if(!a.length){alert('هیچ تعارض ثبت‌شده‌ای وجود ندارد.');return}var last=a[a.length-1];alert('تعداد تعارض‌های ذخیره‌شده: '+a.length+'\nآخرین مورد: '+last.at+'\nمسیرهای نیازمند بررسی:\n'+(last.paths||[]).join('\n')+'\n\nنسخه‌های پایه، محلی و میزبان در حافظه همین دستگاه نگهداری شده‌اند. قبل از هر بازیابی، از هر دو دستگاه پشتیبان بگیرید.')}
function syncTest(){syncConfigFromUI();if(!syncCfg.host||!syncCfg.token){alert('آدرس میزبان و کد اتصال را وارد کنید.');return}syncApi('/api/status').then(function(r){var e=$('#syncState');if(e)e.innerHTML='<b class="in">اتصال برقرار است.</b> نسخه میزبان: '+r.revision+' — شناسه این دستگاه: '+esc(syncDevice());}).catch(function(e){var x=$('#syncState');if(x)x.innerHTML='<b class="out">اتصال ناموفق:</b> '+esc(e.message);});}
function syncRun(){syncConfigFromUI();if(!syncCfg.host||!syncCfg.token){alert('ابتدا آدرس میزبان و کد اتصال را وارد کنید.');return}if(location.protocol==='file:'){alert('برای اتصال وای‌فای، برنامه را از نشانی میزبان باز کنید؛ مثلاً http://192.168.1.10:8765');return}
 syncApi('/api/snapshot').then(async function(remote){
  if(syncCfg.lastSnapshot===null||syncCfg.revision===null){
   if(remote.revision===0){var first=await syncApi('/api/snapshot',{method:'PUT',body:JSON.stringify({base_revision:0,device_id:syncDevice(),data:db})});syncCfg.revision=first.revision;syncCfg.lastSnapshot=JSON.stringify(db);saveSyncCfg();syncAutoStatus('اتصال اولیه انجام شد؛ اطلاعات این دستگاه روی میزبان ثبت شد.','ok');return;}
   syncAutoStatus('میزبان از قبل اطلاعات دارد. برای اتصال امن، ابتدا «دریافت اطلاعات» را انجام دهید؛ ادغام بدون نسخه پایه مجاز نیست.','bad');return;
  }
  await syncReconcile(true);
 }).catch(function(e){var x=$('#syncState');if(x)x.innerHTML='<b class="out">همگام‌سازی انجام نشد:</b> '+esc(e.message);});}
window.addEventListener('online',function(){syncAutoRun()});
window.addEventListener('focus',function(){syncAutoRun()});
document.addEventListener('visibilitychange',function(){if(!document.hidden)syncAutoRun()});
setInterval(function(){if(navigator.onLine)syncAutoRun()},30000);
function syncPull(){syncConfigFromUI();if(!syncCfg.host||!syncCfg.token){alert('ابتدا آدرس میزبان و کد اتصال را وارد کنید.');return}if(!confirm('اطلاعات فعلی این دستگاه با اطلاعات میزبان جایگزین می‌شود. قبل از جایگزینی یک فایل پشتیبان دانلود خواهد شد. ادامه می‌دهید؟'))return;syncApi('/api/snapshot').then(function(r){if(!r.data){alert('هنوز اطلاعاتی روی میزبان ثبت نشده است.');return}syncDownloadBackup(db,'hesabkade-backup-before-host-restore.json');syncReplaceLocal(r.data);syncCfg.revision=r.revision;syncCfg.lastSnapshot=JSON.stringify(r.data);saveSyncCfg();$('#syncState').innerHTML='<b class="in">دریافت اطلاعات از میزبان انجام شد.</b> نسخه '+r.revision;}).catch(function(e){$('#syncState').innerHTML='<b class="out">دریافت انجام نشد:</b> '+esc(e.message);});}
try{var s=localStorage.getItem(K);if(s)db=JSON.parse(s)}catch(e){}
function save(){try{postAuto()}catch(e){console.error('postAuto',e)}try{localStorage.setItem(K,JSON.stringify(db));scheduleHksSync();scheduleAutoSync()}catch(e){alert('فضای ذخیره‌سازی دستگاه کافی نیست؛ فوراً پشتیبان بگیرید.')}}
var $=function(s){return document.querySelector(s)};
var uid=function(){return Date.now().toString(36)+Math.random().toString(36).slice(2,5)};
var f=function(n){return Number(Math.round((n||0)*100)/100).toLocaleString('fa-IR')};
var jd=function(d){if(!d)return '';var p=String(d).slice(0,10).split('-');if(p.length<3)return d;var j=g2j(+p[0],+p[1],+p[2]);return pd(j[0]+'/'+pad(j[1])+'/'+pad(j[2]))};
var today=function(){var d=new Date(),z=function(n){return(n<10?'0':'')+n};return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())};
var P=function(id){return db.products.find(function(p){return p.id==id})};
var Q=function(id){return db.parties.find(function(p){return p.id==id})};
var invBase=function(i){return i.items.reduce(function(a,x){return a+x.qty*x.price},0)-(i.discount||0)};
var invTax=function(i){var r=+i.taxRate||0;if(!r)return 0;var b=invBase(i);return i.taxIncl?b*r/(100+r):b*r/100};
var tot=function(i){return invBase(i)+(i.taxIncl?0:invTax(i))};
function calc(invs){
 var st={},av={},mv=[],cg={},stw={},dw=dwh(),profit=0,list=invs.slice().sort(function(a,b){return a.date<b.date?-1:a.date>b.date?1:(a.no-b.no)});
 db.products.forEach(function(p){st[p.id]=p.oq||0;av[p.id]=p.oc||0;stw[p.id]={};stw[p.id][dw]=p.oq||0});
 function wq(x,d){var w=x.wid||dw;stw[x.pid]=stw[x.pid]||{};stw[x.pid][w]=(stw[x.pid][w]||0)+d}
 list.forEach(function(inv){inv.items.forEach(function(x){
  var q=st[x.pid]||0,a=av[x.pid]||0;
  if(inv.type=='buy'){if(inv.ret){cg[inv.id]=(cg[inv.id]||0)+x.qty*a;st[x.pid]=q-x.qty;wq(x,-x.qty)}else{av[x.pid]=(q*a+x.qty*x.price)/Math.max(q+x.qty,1e-9);st[x.pid]=q+x.qty;wq(x,x.qty)}}
  else{var sg=inv.ret?-1:1;profit+=sg*x.qty*(x.price-a);cg[inv.id]=(cg[inv.id]||0)+x.qty*a;st[x.pid]=q-sg*x.qty;wq(x,-sg*x.qty)}
  mv.push({date:inv.date,no:inv.no,type:((inv.type=='buy')!=!!inv.ret)?'buy':'sell',pid:x.pid,qty:x.qty,price:x.price,bal:st[x.pid]});
 })});
 (db.transfers||[]).forEach(function(t){t.items.forEach(function(x){stw[x.pid]=stw[x.pid]||{};stw[x.pid][t.from]=(stw[x.pid][t.from]||0)-x.qty;stw[x.pid][t.to]=(stw[x.pid][t.to]||0)+x.qty})});
 return {st:st,av:av,mv:mv,profit:profit,cg:cg,stw:stw};
}
function bal(pt){ // positive = party owes us (customer) / we owe (supplier)
 var b=0;db.invoices.forEach(function(i){if(i.partyId==pt.id)b+=(i.ret?-1:1)*(tot(i)-(i.paid||0))});
 db.payments.forEach(function(p){if(p.partyId==pt.id)b-=p.amount});return b;
}
function modal(h){var d=$('#dlg');d.innerHTML=h;if(!d.open)d.showModal()}
function closeM(){$('#dlg').close()}
var tabs=[['dash','داشبورد'],['journal','اسناد حسابداری'],['trial','تراز آزمایشی'],['rep','گزارش‌ها'],['accounts','کدینگ حساب‌ها'],['inv','فاکتورها'],['prod','کالاها'],['xfer','انبارها و انتقال'],['par','طرف‌حساب‌ها'],['ord','سفارش خرید'],['chin','چک دریافتی'],['chout','چک پرداختی'],['kar','کاردکس'],['sync','اتصال و همگام‌سازی'],['set','تنظیمات']];
function go(t){tab=t;render()}
var BRAND={name:'WEB & AI DEV',ad:'طراحی سایت، اپلیکیشن و ...',rights:'تمامی حقوق این برنامه متعلق به توسعه وب و هوش مصنوعی آقای اشکان مهدیزاده می‌باشد.',phone:'09050607021',logo:'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCABIAEgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDxaxfMiDb9TWbrNzCl44g5GeausWisGdGA3DFaXgPSLO506+1a9sRqEsd3FaRRyRySQw7kd2lkVCGYDaABkDLZNKrVVKHPIIxcnZHIwNPeSiC0hlnmbgJEpZj9AK1x4S1ePDajHFpwboLyUI5+kfL/AKV1Oq6zemxFraa3HpY4aS3skjhQJsBZfLtwzEht3Lt90DOK5/T7/TbSUOkl5eSE5LELCp/H5if0qKVSpWemnyb/AMkvxCcYwV3r+H+ZHpuhWTzyNdX0xtYm2MYYD5kr/wByNSeT6k4Arei0Pw/cQO8ltr+mRr1nkWO5jX3YLtIH51gWlubuG0jLsgu28oY5wXmOT+SfyroLJIodUs7y001ozsiVo7e6W2QIy8BncEM7ry2MDnpXv06cYRS30X4nj1ZylJtMxvEvhW40WOC6WWG9024z5F5bkmN8dRzgqw7qQDTfCPg7WvFt99l0SykuGB+d+iRj1ZjwK7gSnVdG1XS1EIubgCLyFIwL2KRiuCvykvDuUMvDMD0zXd/CrWb7wX8L77X/ABDdMLTZ/oGn7VTPoxwM5c45PYZryc6xDwtNSpatuyXmd2XxdVtT6HhHjvwzP4P8RT6PdXEVxPAqF3iztyyhsDPpnFFS/EfX4/FPjHUNVt1YRXLKyq3VfkUY/Ag0Vjh3UdKLqfFbX1OqaipNR2KF9KIbCON+p5+lWEVofh7dR3AdUk1WCQqOpXypKseEtOXxL4803T7pcwPIWdf7yopcr+O3H41L4tuCYtXj+7s1WLgcYxG/+NcmIrXqxoryf42N6VP3HUfp+BOLiyja6n8Nw3EUcltHa2qx27LOil8yuz9GfC43A4+cAAAYrP8AEskup6lNqEqWNkAoURCVDLJjjc4TrIepOAM1oAHUrG3lu70TSsxVjcN5pA54XHmsDwOw4H41mahBpSSI15NdxzlT+7gg3bscAlnZccAdFruwsKNNe0d3JO2zt99vzOKtKpOShok9el/zNXSbe5tNF0bVtjPpiK6XRQbmiIkcrIB1G0nOR6Y710PiTV471f3NhaWbJGkZ+zSqDKyKqmXe42orZXCgZ7cc1z2h3t1ceDW0+yilnkaKSPZEpb7xbrjp171raD4F8Raup3SW+njAAlll3Mo4z8qg+ncivWxmNwuDhFzqJXir9722POw+FxGIlJKG0nb0uZaa/LBcJqHmefcWskV4PNI3hoyIxDKAAOBnaRj1PtN8TvEN1qsWkIksg0ua3F1DC/3lJLIQ3Y4KkA+nPeu0tvDPgPwt5R8U65P4hvwwEWmwuArv0AKqSR9WYfSvJfF+vT+JPENzqM0MUCsRHDbxDCQRqMJGo9ABXkRxlPHNTjBuMdpNW18j0I4eeFbi5avdLt0uZkbBOcDPr6UUwKQOQeaK2LTNfS9RufDviOx1myIeW1mEig9GHdT7EEj8a6vxtp9nr0U+teFLiKazvJkuJ7WRwk1rIFIKsOhHPBB5riyd8G0iqCmW3m3Rs0Tf3lbBxXDVw3PNVYO0l+KOmnV5YuEtmdBZxalql5a6PpkMtzdu+IklAZV6knDMwAGevFd5Hp/w7+Hce3xBI3ivxIoy9nbHFrA3ox6E/XP+6K4Pw5qFxBY6qbSZhqcqoilCBI0WfnCf7XsOfyra0C18OizeW98Ha1dCMZaWS5aJM1z4zEVJycZ3UV0jZXb821p6avuXRw8Erwd2++v6Fm9+JOo+IL5LWzgsdC0xQWIt4d5jjAycDGCewwvWte7tNP1O0ktb64nQDzEN0NQlkYOiK7Ex42sOXGAozgdM1l+H/EfgFtRWzvPCRtILgmL7cb52a3yCA4HfBxVS51OfRJJotRkllCvIUeCSXE25Qu5XDbQCMn2yOM1x+yUZJUqbi/ld+d03fzuzfmcovnldfgcnGP7D1SVJIhLe2spUEthFZTwcdTyM9RVKMkEk8nOSaW7uJby8nu5zmWaQyP8AUnNI2Aox3r6NSbik+h5PKlJtEqHcSSetFMjBfAz1P6UVJoi7ZWdzew38lnsZbKD7TKpbDFNwUlR3xkE+1aEvhfVVlnF+ILIW80UDm6k2APIhdR0P8IyfSq+i3tzo2pw39oiPJHuVo3HyupGCp9jmtI+Mdbe40m6uVNw9hLJKH+YGV2GPmYd1BwPQVwVXiFL92lb8f6/z8jogqTXvPX+v6+RXh8H3U93LFBqWjSCKA3Msi3WUjQMq/MdvXLDH40l5aa/baldaJIRNNarueNGV124BBBPXIYe/PrVmDxbfpfyXkdpetLNbm0Z2vZmk27lb5X6rgjoPWo08R6hJr15qgtE+0XEaK8ZV2BUAD5ucsGwA2eGzzU0o1pz/AH0Va3luVJwjH3HqZWj6Tf65LMmnrFI8ULTtuIUbR2HqTnAHeoRply1tpkzNAkN/I0cJJxgqwUluOBkirthqV/p3mtZwKjyTCdnMRYfLkgAHoAcn8Panx6ldpqGnzRWZU6ddm4SJQ2AzOG2n05GK9VqnGk3F+9bbz/4Y8/8Aeur7y938bW/zsPn8IX0LWzfbtJktJ5GhF5FdhoUkVdxRyBlWx0BHNQXvhq6tba9nju9PvI7KNJZ/ss+8qjttBxgdDjPpketa9p4tvbC7jk07SBaxNPJcvGjyFppZEZN288jAY4x61S/4SW7i19NWa0kbfCbeaK7mkmWdCPuszc4xg49ga8pTxTeq/L7vuO/ko9zO1XTLjS72O0vQkc7QpMyI24oHXcA3o2CCR2zRUc81xf3txf3jmS4nkMkjnuSaK7Yc3Kufcwdr6bFm63xSYYY9qhlabyxslmEfJKRybRzjP8hRRQgI0uHG0h7zg5GJgMHjn7vsKWG6aOSVne75jCIRNgjByMnHI9qKKErAMecBT5XnrIxwW83IK854x1OacbpxcSPC92kbtvYed8zEElSTjkjjtRRVWENe6yqqXvSBgAGccY6fw9qhedmOHeUxjGFdt2CBj+XFFFK1h3J13OqkgpGOue9FFFAH/9k='};
function brand(){
 var b=document.getElementById('brand');
 if(!b){b=document.createElement('div');b.id='brand';document.body.appendChild(b)}
 b.innerHTML='<img src="'+BRAND.logo+'" alt="" style="height:34px;width:34px;border-radius:6px"><div style="text-align:center;line-height:1.6"><div><b dir="ltr">'+BRAND.name+'</b> — <span>'+BRAND.ad+'</span></div><div><a dir="ltr" href="tel:'+BRAND.phone+'" style="color:inherit;font-weight:700">'+BRAND.phone+'</a></div><div style="font-size:10px">'+BRAND.rights+'</div></div>';
}
setInterval(brand,2000);
function render(){
 brand();applyInv();
 $('#hd').textContent=db.name;
 $('#nav').innerHTML=tabs.map(function(t){return '<button class="'+(t[0]==tab?'on':'')+'" onclick="go(\''+t[0]+'\')">'+t[1]+'</button>'}).join('');
 $('#app').innerHTML='<div id="alm">'+alarms()+'</div>'+({dash:vDash,journal:vJournal,trial:vTrial,rep:vRep,accounts:vAccounts,inv:vInv,prod:vProd,xfer:vXfer,par:vPar,ord:vOrd,chin:function(){return vChq('in')},chout:function(){return vChq('out')},kar:vKar,sync:vSync,set:vSet})[tab]();
 if(tab=='set')updateInvoicePreview();
}
function vDash(){
 var c=calc(db.invoices),val=0,sell=0,buy=0,low=[];
 db.products.forEach(function(p){var q=c.st[p.id]||0;val+=q*(c.av[p.id]||0);if(q<=(p.min||0))low.push(p)});
 db.invoices.forEach(function(i){if(i.type=='sell')sell+=tot(i);else buy+=tot(i)});
 var rec=0,pay=0;db.parties.forEach(function(p){var b=bal(p);if(p.type=='customer')rec+=b;else pay+=b});
 return '<div class="grid">'+[['ارزش موجودی انبار',val],['جمع فروش',sell],['جمع خرید',buy],['سود ناخالص (میانگین موزون)',c.profit],['مطالبات از مشتریان',rec],['بدهی به تأمین‌کنندگان',pay]].map(function(s){return '<div class="card stat"><span>'+s[0]+'</span><b>'+f(s[1])+'</b></div>'}).join('')+'</div>'+
 '<div class="card"><b>کالاهای کم‌موجودی</b>'+(low.length?'<div class="sc"><table><tr><th>کالا</th><th>موجودی</th><th>حداقل</th></tr>'+low.map(function(p){return '<tr><td>'+p.name+'</td><td class="out">'+f(c.st[p.id]||0)+'</td><td>'+f(p.min||0)+'</td></tr>'}).join('')+'</table></div>':'<p class="mu">موردی نیست.</p>')+'</div>';
}
function vInv(){
 var l=db.invoices.slice().sort(function(a,b){return a.date<b.date?1:-1}),locked=hksInvoiceBlocked();
 return (locked?'<div class="card" style="border:1px solid var(--rd,#c33)"><b class="out">صدور فاکتور موقتاً متوقف است</b><p>تا زمانی که تعارض‌های همگام‌سازی اصلاح و ارسال آن‌ها به سرور تأیید نشود، امکان ثبت فاکتور جدید یا تبدیل پیش‌فاکتور به فاکتور وجود ندارد. از بخش «اتصال و همگام‌سازی»، تعارض‌ها را بررسی کنید.</p></div>':'')+'<div class="row"><button class="btn" onclick="editPro()">+ پیش‌فاکتور جدید</button><button class="btn g" '+(locked?'disabled title="ابتدا تعارض‌های همگام‌سازی را رفع کنید"':'')+' onclick="editInv()">+ فاکتور مستقیم (خرید/فروش)</button></div>'+vPro()+'<div class="card sc"><table><tr><th>شماره</th><th>نوع</th><th>تاریخ</th><th>طرف‌حساب</th><th>مبلغ</th><th>پرداختی</th><th></th></tr>'+
 l.map(function(i){var p=Q(i.partyId);return '<tr><td>'+i.no+'</td><td class="'+(i.type=='buy'?'in':'out')+'">'+(i.ret?'برگشت از ':'')+(i.type=='buy'?'خرید (ورود)':'فروش (خروج)')+'</td><td>'+jd(i.date)+'</td><td>'+(p?p.name:'-')+'</td><td>'+f(tot(i))+'</td><td>'+f(i.paid)+'</td><td><button class="btn s" onclick="printInv(\''+i.id+'\')">چاپ / ارسال</button> <button class="btn s g" onclick="editInv(\''+i.id+'\')">ویرایش/اصلاح قیمت</button> <button class="btn s r" onclick="delInv(\''+i.id+'\')">حذف</button></td></tr>'}).join('')+'</table>'+(l.length?'':'<p class="mu">فاکتوری ثبت نشده.</p>')+'</div>';
}
function editInv(id){
 if(!id&&hksInvoiceBlocked()){alert('تا زمان رفع و تأیید تعارض‌های همگام‌سازی، صدور فاکتور جدید مجاز نیست.');return}
 ed=id?JSON.parse(JSON.stringify(db.invoices.find(function(i){return i.id==id}))):{id:null,no:db.invoices.reduce(function(a,i){return Math.max(a,i.no)},0)+1,type:'sell',date:today(),partyId:'',items:[{pid:'',qty:1,price:0}],discount:0,paid:0,note:''};
 showEd();
}
function showEd(){
 if(ed.taxRate===undefined&&!ed.id){var tx=db.accounting.tax;ed.taxRate=tx.enabled?tx.rate:0;ed.taxIncl=!!tx.priceIncludesTax}
 var pt=db.parties.filter(function(p){return p.type==(ed.type=='buy'?'supplier':'customer')});
 modal('<h3>'+(ed.pro?'پیش‌فاکتور':'فاکتور')+' شماره '+ed.no+'</h3>'+(ed.pro?'<p class="mu">'+valid(ed)+'</p>':'')+'<div class="row"><div style="'+(ed.pro?'display:none':'')+'"><label>نوع</label><select onchange="ed.type=this.value;ed.partyId=\'\';showEd()"><option value="sell"'+(ed.type=='sell'?' selected':'')+'>فروش (خروج از انبار)</option><option value="buy"'+(ed.type=='buy'?' selected':'')+'>خرید (ورود به انبار)</option></select></div><div style="'+(ed.pro?'display:none':'')+'"><label>حالت</label><select onchange="ed.ret=this.value==\'1\';showEd()"><option value="0">عادی</option><option value="1"'+(ed.ret?' selected':'')+'>برگشت از '+(ed.type=='buy'?'خرید':'فروش')+'</option></select></div><div><label>تاریخ (شمسی)</label><input dir="ltr" placeholder="۱۴۰۵/۰۸/۲۵" value="'+jd(ed.date)+'" onchange="setD(this)"></div><div><label>'+(ed.type=='buy'?'تأمین‌کننده':'مشتری')+'</label><select onchange="ed.partyId=this.value"><option value="">انتخاب...</option>'+pt.map(function(p){return '<option value="'+p.id+'"'+(p.id==ed.partyId?' selected':'')+'>'+p.name+'</option>'}).join('')+'</select></div></div>'+
 '<div class="sc"><table><tr><th>کالا</th><th>انبار</th><th>تعداد</th><th>قیمت واحد</th><th>جمع</th><th></th></tr>'+ed.items.map(function(x,i){return '<tr><td style="min-width:150px"><select onchange="setRow('+i+',\'pid\',this.value)"><option value="">انتخاب...</option>'+db.products.map(function(p){return '<option value="'+p.id+'"'+(p.id==x.pid?' selected':'')+'>'+p.name+'</option>'}).join('')+'</select></td><td><select onchange="setRow('+i+',\'wid\',this.value)">'+whOpts(x.wid)+'</select></td><td><input type="number" step="any" value="'+x.qty+'" oninput="setRow('+i+',\'qty\',this.value)"></td><td><input type="number" step="any" value="'+x.price+'" oninput="setRow('+i+',\'price\',this.value)"></td><td id="rt'+i+'">'+f(x.qty*x.price)+'</td><td><button class="btn s r" onclick="ed.items.splice('+i+',1);showEd()">×</button></td></tr>'}).join('')+'</table></div>'+
 '<button class="btn s g" onclick="ed.items.push({pid:\'\',qty:1,price:0});showEd()">+ ردیف</button><div class="row" style="margin-top:8px"><div><label>تخفیف</label><input type="number" value="'+ed.discount+'" oninput="ed.discount=+this.value;updT()"></div><div style="'+(ed.pro?'display:none':'')+'"><label>مبلغ پرداخت‌شده</label><input type="number" value="'+ed.paid+'" oninput="ed.paid=+this.value"></div></div><label>توضیحات</label><input value="'+(ed.note||'')+'" oninput="ed.note=this.value"><p><b>جمع کل: <span id="gt">'+f(tot(ed))+'</span></b> <span class="mu" id="gtx">'+(ed.taxRate?'(مالیات/عوارض '+ed.taxRate+'٪: '+f(invTax(ed))+')':'')+'</span></p><div class="row"><button class="btn" onclick="'+(ed.pro?'savePro(0)':'saveInv()')+'">ذخیره</button>'+(ed.pro?'<button class="btn" style="background:var(--ok)" onclick="savePro(1)">صدور فاکتور فروش نهایی</button>':'')+'<button class="btn g" onclick="closeM()">انصراف</button></div>');
}
function setRow(i,k,v){var x=ed.items[i];if(k=='wid'){x.wid=v;return}if(k=='pid'){x.pid=v;var p=P(v);if(p&&ed.type=='sell')x.price=p.price||0;showEd();return}x[k]=+v;var e=$('#rt'+i);if(e)e.textContent=f(x.qty*x.price);updT()}
function updT(){$('#gt').textContent=f(tot(ed));var e=$('#gtx');if(e)e.textContent=ed.taxRate?'(مالیات/عوارض '+ed.taxRate+'٪: '+f(invTax(ed))+')':''}
function saveInv(){
 if(hksInvoiceBlocked()){alert('تا زمان رفع و تأیید تعارض‌های همگام‌سازی، ثبت فاکتور مجاز نیست.');return}
 ed.items=ed.items.filter(function(x){return x.pid});
 if(!ed.partyId){alert('طرف‌حساب را انتخاب کنید');return}
 if(!ed.items.length){alert('حداقل یک کالا لازم است');return}
 var rest=db.invoices.filter(function(i){return i.id!=ed.id}),t=JSON.parse(JSON.stringify(ed));t.id=t.id||'x';
 var c=calc(rest.concat([t])),neg=negStock(c);
 if(neg.length&&db.accounting.blockNegative){alert('موجودی منفی مجاز نیست: '+neg.map(function(k){return P(k)?P(k).name:k}).join('، '));return}
 if(neg.length&&!confirm('موجودی منفی می‌شود برای: '+neg.map(function(k){return P(k)?P(k).name:k}).join('، ')+'\nادامه می‌دهید؟'))return;
 if(ed.id){db.invoices=db.invoices.map(function(i){return i.id==ed.id?ed:i})}else{ed.id=uid();db.invoices.push(ed)}
 save();closeM();render();
}
function delInv(id){if(confirm('این فاکتور حذف شود؟ موجودی بازمحاسبه می‌شود.')){db.invoices=db.invoices.filter(function(i){return i.id!=id});save();render()}}
function vProd(){
 var c=calc(db.invoices);
 return '<div class="row"><button class="btn" onclick="editProd()">+ کالای جدید</button></div><div class="card sc"><table><tr><th>کد</th><th>نام</th><th>واحد</th><th>موجودی</th><th>میانگین خرید</th><th>قیمت فروش</th><th>ارزش</th><th></th></tr>'+db.products.map(function(p){var q=c.st[p.id]||0,a=c.av[p.id]||0;return '<tr><td>'+(p.code||'')+'</td><td>'+p.name+'</td><td>'+(p.unit||'')+'</td><td class="'+(q<=(p.min||0)?'out':'')+'">'+f(q)+'</td><td>'+f(a)+'</td><td>'+f(p.price)+'</td><td>'+f(q*a)+'</td><td><button class="btn s g" onclick="editProd(\''+p.id+'\')">ویرایش</button> <button class="btn s r" onclick="delProd(\''+p.id+'\')">حذف</button></td></tr>'}).join('')+'</table></div>';
}
function editProd(id){
 var p=id?P(id):{name:'',code:'',unit:'عدد',min:0,price:0};
 modal('<h3>'+(id?'ویرایش':'افزودن')+' کالا</h3><label>نام</label><input id="pn" value="'+p.name+'"><label>کد</label><input id="pc" value="'+(p.code||'')+'"><label>واحد</label><input id="pu" value="'+(p.unit||'')+'"><label>حداقل موجودی (هشدار)</label><input id="pm" type="number" value="'+(p.min||0)+'"><label>قیمت فروش پیش‌فرض</label><input id="pp" type="number" value="'+(p.price||0)+'"><label>موجودی اولیه (اول دوره)</label><input id="po" type="number" step="any" value="'+(p.oq||0)+'"><label>قیمت خرید واحد (برای موجودی اولیه)</label><input id="pq" type="number" step="any" value="'+(p.oc||0)+'"><div class="row" style="margin-top:10px"><button class="btn" onclick="saveProd(\''+(id||'')+'\')">ذخیره</button><button class="btn g" onclick="closeM()">انصراف</button></div>');
}
function saveProd(id){
 var o={name:$('#pn').value.trim(),code:$('#pc').value,unit:$('#pu').value,min:+$('#pm').value,price:+$('#pp').value,oq:+$('#po').value||0,oc:+$('#pq').value||0};
 if(!o.name){alert('نام لازم است');return}
 if(id)Object.assign(P(id),o);else{o.id=uid();db.products.push(o)}
 save();closeM();render();
}
function delProd(id){
 if(db.invoices.some(function(i){return i.items.some(function(x){return x.pid==id})})){alert('این کالا در فاکتور استفاده شده و قابل حذف نیست.');return}
 if(confirm('حذف شود؟')){db.products=db.products.filter(function(p){return p.id!=id});save();render()}
}
function vPar(){
 return '<div class="row"><button class="btn" onclick="editPar()">+ طرف‌حساب جدید</button></div><div class="card sc"><table><tr><th>نام و نام خانوادگی</th><th>نوع</th><th>تلفن</th><th>معرف</th><th>مانده</th><th></th></tr>'+db.parties.map(function(p){var b=bal(p);return '<tr><td>'+p.name+'</td><td>'+(p.type=='customer'?'مشتری':'تأمین‌کننده')+'</td><td>'+(p.phone||'')+'</td><td>'+(p.type=='customer'&&(p.rf||p.rp)?esc(p.rf||'')+(p.rp?' <a dir="ltr" href="tel:'+esc(p.rp)+'" style="color:inherit">'+esc(p.rp)+'</a>':''):'')+'</td><td class="'+(b>0?'out':'')+'">'+f(Math.abs(b))+' '+(b==0?'':p.type=='customer'?(b>0?'بدهکار':'بستانکار'):(b>0?'بستانکار':'بدهکار'))+'</td><td>'+(p.type=='customer'?'<button class="btn s g" title="معرف" onclick="editRef(\''+p.id+'\')">👤 معرف</button> ':'')+'<button class="btn s" onclick="editPay(\''+p.id+'\')">ثبت دریافت/بدهی</button> <button class="btn s g" onclick="editPar(\''+p.id+'\')">ویرایش</button> <button class="btn s r" onclick="delPar(\''+p.id+'\')">حذف</button></td></tr>'}).join('')+'</table></div>';
}
function editPar(id){
 var p=id?Q(id):{name:'',type:'customer',phone:''};
 modal('<h3>'+(id?'ویرایش':'افزودن')+' طرف‌حساب</h3><label>نام</label><input id="qn" value="'+esc(p.fn!=null?p.fn:p.name)+'"><label>نام خانوادگی</label><input id="ql" value="'+esc(p.ln||'')+'"><label>نوع</label><select id="qt"><option value="customer"'+(p.type=='customer'?' selected':'')+'>مشتری</option><option value="supplier"'+(p.type=='supplier'?' selected':'')+'>تأمین‌کننده</option></select><label>تلفن</label><input id="qp" value="'+(p.phone||'')+'"><div class="row" style="margin-top:10px"><button class="btn" onclick="savePar(\''+(id||'')+'\')">ذخیره</button><button class="btn g" onclick="closeM()">انصراف</button></div>');
}
function savePar(id){
 var fn=$('#qn').value.trim(),ln=$('#ql').value.trim(),o={fn:fn,ln:ln,name:(fn+' '+ln).trim(),type:$('#qt').value,phone:$('#qp').value};
 if(!o.name){alert('نام لازم است');return}
 if(id)Object.assign(Q(id),o);else{o.id=uid();db.parties.push(o)}
 save();closeM();render();
}
function delPar(id){
 if(db.invoices.some(function(i){return i.partyId==id})){alert('این طرف‌حساب فاکتور دارد و قابل حذف نیست.');return}
 if(confirm('حذف شود؟')){db.parties=db.parties.filter(function(p){return p.id!=id});save();render()}
}
function editPay(id){
 var p=Q(id),h=db.payments.filter(function(x){return x.partyId==id});
 modal('<h3>'+esc(p.name)+' — حساب</h3><div class="row"><div><label>نوع</label><select id="yt"><option value="pay">'+(p.type=='customer'?'دریافت از مشتری (کم‌کردن بدهی)':'پرداخت به تأمین‌کننده (کم‌کردن بدهی)')+'</option><option value="debt">'+(p.type=='customer'?'ثبت بدهی جدید مشتری':'ثبت بدهی جدید ما به او')+'</option></select></div><div><label>مبلغ</label><input id="ya" type="number"></div><div><label>تاریخ</label><input id="yd" dir="ltr" value="'+jd(today())+'"></div><div><label>توضیح</label><input id="yn"></div></div><div class="row"><button class="btn" onclick="savePay(\''+id+'\')">ثبت</button><button class="btn g" onclick="closeM()">بستن</button></div><div class="sc"><table><tr><th>تاریخ</th><th>مبلغ</th><th>توضیح</th><th></th></tr>'+h.map(function(x){return '<tr><td>'+jd(x.date)+'</td><td class="'+(x.amount<0?'out':'in')+'">'+(x.amount<0?'بدهی ':'تسویه ')+f(Math.abs(x.amount))+'</td><td>'+esc(x.note)+'</td><td><button class="btn s r" onclick="delPay(\''+x.id+'\',\''+id+'\')">حذف</button></td></tr>'}).join('')+'</table></div>');
}
function savePay(id){var a=Math.abs(+$('#ya').value);if(!a)return;if($('#yt').value=='debt')a=-a;db.payments.push({id:uid(),partyId:id,amount:a,date:jIso($('#yd').value)||today(),note:$('#yn').value.trim()});save();closeM();render()}
function delPay(x,id){db.payments=db.payments.filter(function(p){return p.id!=x});save();editPay(id);render()}
function vKar(){
 var c=calc(db.invoices),m=c.mv.filter(function(x){return !kp||x.pid==kp});
 var op=db.products.filter(function(p){return (p.oq||0)&&(!kp||p.id==kp)}).map(function(p){return '<tr><td>-</td><td>اولیه</td><td>'+p.name+'</td><td class="in">'+f(p.oq)+'</td><td></td><td>'+f(p.oc)+'</td><td>'+f(p.oq)+'</td></tr>'}).join('');
 return '<div class="row"><select onchange="kp=this.value;render()"><option value="">همه کالاها</option>'+db.products.map(function(p){return '<option value="'+p.id+'"'+(p.id==kp?' selected':'')+'>'+p.name+'</option>'}).join('')+'</select></div><div class="card sc"><table><tr><th>تاریخ</th><th>فاکتور</th><th>کالا</th><th>ورود</th><th>خروج</th><th>قیمت</th><th>مانده</th></tr>'+op+m.map(function(x){var p=P(x.pid);return '<tr><td>'+jd(x.date)+'</td><td>'+x.no+'</td><td>'+(p?p.name:'')+'</td><td class="in">'+(x.type=='buy'?f(x.qty):'')+'</td><td class="out">'+(x.type=='sell'?f(x.qty):'')+'</td><td>'+f(x.price)+'</td><td>'+f(x.bal)+'</td></tr>'}).join('')+'</table></div>';
}
function vSync(){return vSyncLan()+vHks()}
function vSyncLan(){
 var host=syncCfg.host||'';
 return '<div class="card"><b>همگام‌سازی در شبکه محلی Wi-Fi (LAN)</b><p class="mu">برای همگام‌سازی بدون اینترنت، دستگاه‌ها را به یک Wi-Fi وصل کنید و نشانی سرور محلی را وارد کنید. اطلاعات ابتدا روی همین دستگاه ذخیره می‌شود.</p><label>نشانی سرور محلی</label><input id="syncHost" dir="ltr" placeholder="http://192.168.1.10:8765" value="'+esc(host)+'"><label>کد اتصال سرور محلی</label><input id="syncToken" dir="ltr" autocomplete="off" placeholder="کد محرمانه سرور" value="'+esc(syncCfg.token)+'"><div class="row" style="margin-top:12px"><button class="btn g" onclick="syncTest()">بررسی اتصال</button><button class="btn" onclick="syncRun()">اتصال / همگام‌سازی</button></div><div id="syncState" class="accounting-note">شناسه این دستگاه: '+esc(syncDevice())+'<br>وضعیت: '+(navigator.onLine?'آنلاین':'آفلاین')+'</div><div class="row" style="margin-top:10px"><button class="btn g" onclick="syncPull()">دریافت از سرور محلی</button><button class="btn g" onclick="syncShowConflicts()">بررسی تعارض‌ها</button></div><p class="mu">همگام‌سازی خودکار: '+(syncCfg.autoSync===false?'خاموش':'روشن')+' — تغییرات مستقل ادغام می‌شوند و تعارض‌ها بدون بازنویسی خودکار نگه داشته می‌شوند.</p></div>'
}
function vSet(){
 return '<div class="card"><b>هشدار چک‌ها</b><label>چک‌های دریافتی (قرمز): چند روز مانده به سررسید هشدار نمایش داده شود</label><input type="number" min="0" value="'+alD('ai')+'" oninput="setAl(\'ai\',this.value)"><label>چک‌های پرداختی (سبز): چند روز مانده به سررسید هشدار نمایش داده شود</label><input type="number" min="0" value="'+alD('ao')+'" oninput="setAl(\'ao\',this.value)"></div>'+
 '<div class="card"><b>شخصی‌سازی سربرگ و متن فاکتور</b><p class="mu">نام و متن زیر فاکتور را اینجا تغییر دهید؛ تغییرات به‌صورت خودکار ذخیره می‌شوند و در چاپ و ارسال فاکتور اعمال خواهند شد.</p><label>نام درج‌شده در بالای فاکتور</label><input value="'+esc(INV.t1)+'" oninput="setInv(\'t1\',this.value);updateInvoicePreview()"><label>توضیح زیر نام (اختیاری)</label><input value="'+esc(INV.t2)+'" oninput="setInv(\'t2\',this.value);updateInvoicePreview()"><label>جمله پایین فاکتور</label><textarea rows="3" oninput="setInv(\'ft\',this.value);updateInvoicePreview()">'+esc(INV.ft)+'</textarea><div id="invoiceSettingsPreview" class="iv" style="border:1px dashed #9aa;padding:12px;border-radius:8px;margin-top:10px"><div style="font-size:22px;font-weight:bold;text-align:center" id="invPrevName"></div><div style="text-align:center;margin-top:4px" id="invPrevSub"></div><div style="border-top:1px solid #999;margin:12px 0"></div><div style="font-size:12px" id="invPrevFoot"></div></div><label>آدرس درج‌شده در فاکتور</label><input value="'+esc(INV.addr)+'" oninput="setInv(\'addr\',this.value)"><label>تلفن‌ها (با ویرگول جدا کنید)</label><input value="'+esc(INV.tel.join('، '))+'" oninput="setInv(\'tel\',this.value)"></div>'+
 '<div class="card"><b>تنظیمات پایه حسابداری</b><p class="mu">واحد مبنا برای ثبت اسناد ریال است؛ مبالغ فرم سند به تومان وارد می‌شوند. نمایش هر دو واحد قابل انتخاب است.</p><label>نحوه نمایش مبالغ</label><select onchange="db.accounting.displayCurrency=this.value;save();render()"><option value="both"'+(db.accounting.displayCurrency==='both'?' selected':'')+'>نمایش تومان و ریال</option><option value="TOMAN"'+(db.accounting.displayCurrency==='TOMAN'?' selected':'')+'>فقط تومان</option><option value="IRR"'+(db.accounting.displayCurrency==='IRR'?' selected':'')+'>فقط ریال</option></select><label><input type="checkbox" style="width:auto" '+(db.accounting.tax.enabled?'checked':'')+' onchange="db.accounting.tax.enabled=this.checked;save()"> فعال‌سازی محاسبه مالیات در فاکتورها (در مرحله اتصال فروش)</label><label>نرخ پیش‌فرض مالیات و عوارض (%)</label><input type="number" min="0" max="100" step="0.01" value="'+(db.accounting.tax.rate||0)+'" onchange="db.accounting.tax.rate=Math.max(0,Math.min(100,+this.value||0));save()"><label><input type="checkbox" style="width:auto" '+(db.accounting.tax.priceIncludesTax?'checked':'')+' onchange="db.accounting.tax.priceIncludesTax=this.checked;save()"> قیمت‌های فاکتور شامل مالیات هستند</label><p class="mu">این تنظیمات فعلاً ذخیره می‌شوند؛ محاسبه مالیات به فاکتور در مرحله اتصال خرید و فروش اضافه خواهد شد.</p><label><input type="checkbox" style="width:auto" '+(db.accounting.blockNegative?'checked':'')+' onchange="db.accounting.blockNegative=this.checked;save()"> جلوگیری از موجودی منفی (فاکتور یا انتقال ثبت نشود)</label><b>انبارها</b><p>تعداد انبارهای تعریف‌شده: '+db.accounting.warehouses.length+' — انبار پیش‌فرض: '+esc((db.accounting.warehouses.find(function(w){return w.default})||{}).name||'تعریف نشده')+'</p></div>'+'<div class="card"><label>نام کسب‌وکار در سربرگ برنامه</label><input value="'+esc(db.name)+'" oninput="db.name=this.value;save();$(\'#hd\').textContent=this.value"></div><div class="card"><p>داده‌های محلی روی همین دستگاه ذخیره می‌شوند؛ مرتب پشتیبان بگیرید. برای اتصال شبکه محلی از بخش «اتصال و همگام‌سازی» استفاده کنید.</p><div class="row"><button class="btn" onclick="exp()">دریافت پشتیبان (JSON)</button><button class="btn g" onclick="$(\'#imp\').click()">بازیابی از پشتیبان</button><button class="btn r" onclick="if(confirm(\'همه داده‌ها پاک شود؟\')){db={name:\'انبار من\',products:[],parties:[],invoices:[],payments:[]};save();render()}">پاک‌کردن همه</button></div><input id="imp" type="file" accept=".json" style="display:none" onchange="imp(this)"></div>';
}
function updateInvoicePreview(){
 var n=$('#invPrevName'),sub=$('#invPrevSub'),foot=$('#invPrevFoot');
 if(n)n.textContent=INV.t1||'نام کسب‌وکار';
 if(sub)sub.textContent=INV.t2||'';
 if(foot)foot.textContent=INV.ft||'';
}
var INV={t1:'اسلب سنتر',t2:'مرکز تخصصی چسب و ابزار نصب',addr:'خیابان مسجد جامع، پلاک ۷۵ و ۷۷',tel:['۰۹۱۲۵۷۵۹۶۸۷','۰۹۱۹۳۱۹۸۵۸۲'],ft:'کلیه محصولات که دارای گارانتی و خدمات پس از فروش از جانب شرکت تولید کننده بوده و فروشگاه مسئولیتی در قبال آن ندارد.'};
function printInv(id){
 var i=db.invoices.find(function(x){return x.id==id})||(db.proformas||[]).find(function(x){return x.id==id}),p=Q(i.partyId),t=tot(i),sub=t+(i.discount||0);
 var h='<div class="iv"><div style="text-align:center;border-bottom:2px solid #000;padding-bottom:8px;margin-bottom:10px"><div style="font-size:26px;font-weight:700">'+INV.t1+'</div><div style="font-size:14px;margin-top:4px">'+INV.t2+'</div></div>'+
 '<div style="display:flex;justify-content:space-between;margin-bottom:6px"><span>'+(i.created?'پیش‌فاکتور':i.type=='buy'?'فاکتور خرید':'فاکتور فروش')+' شماره '+i.no+'</span><span>تاریخ: '+jd(i.date)+'</span></div>'+(i.created?'<div style="margin-bottom:6px">'+valid(i)+'</div>':'')+
 '<div style="margin-bottom:8px">'+(i.type=='buy'?'تأمین‌کننده':'مشتری')+': '+(p?p.name:'-')+(p&&p.phone?' — '+p.phone:'')+'</div>'+
 '<table style="width:100%;border-collapse:collapse"><tr><th>ردیف</th><th>کالا</th><th>تعداد</th><th>واحد</th><th>قیمت واحد</th><th>جمع</th></tr>'+
 i.items.map(function(x,k){var q=P(x.pid);return '<tr><td>'+(k+1)+'</td><td>'+(q?q.name:'')+'</td><td>'+f(x.qty)+'</td><td>'+(q&&q.unit?q.unit:'')+'</td><td>'+f(x.price)+'</td><td>'+f(x.qty*x.price)+'</td></tr>'}).join('')+'</table>'+
 '<div style="margin:10px 0;line-height:1.9">جمع کالاها: '+f(sub)+(i.discount?'<br>تخفیف: '+f(i.discount):'')+'<br><b>مبلغ نهایی: '+f(t)+'</b>'+(i.created?'':'<br>پرداخت‌شده: '+f(i.paid)+'<br>مانده: '+f(t-(i.paid||0)))+'</div>'+
 (i.note?'<div>توضیحات: '+esc(i.note)+'</div>':'')+
 '<div style="margin-top:18px;border-top:1px solid #000;padding-top:8px;text-align:center;font-size:12px">'+esc(INV.ft)+'<div style="margin-top:6px;font-weight:700">آدرس: '+INV.addr+'</div><div>تلفن: '+INV.tel.join(' — ')+'</div></div></div>';
 $('#pv').innerHTML=h;
 modal(h+'<div class="row" style="margin-top:10px"><button class="btn" onclick="window.print()">چاپ / ذخیره PDF</button><button class="btn" onclick="shareInv(\''+id+'\',\'s\')">ارسال</button><button class="btn g" onclick="shareInv(\''+id+'\',\'w\')">واتساپ</button><button class="btn g" onclick="shareInv(\''+id+'\',\'m\')">پیامک</button><button class="btn g" onclick="shareInv(\''+id+'\',\'c\')">کپی متن</button><button class="btn g" onclick="closeM()">بستن</button></div>');
}
var esc=function(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')};
function alD(k){var S=db.set||{};return S[k]==null?7:S[k]}
function setAl(k,v){db.set=db.set||{};db.set[k]=Math.max(0,+v||0);save();var e=$('#alm');if(e)e.innerHTML=alarms()}
function chD(c){return Math.round((new Date(c.date+'T00:00:00')-new Date(today()+'T00:00:00'))/864e5)}
function alarms(){
 var h='';
 (db.cheques||[]).filter(function(c){return c.status!='done'}).sort(function(a,b){return a.date<b.date?-1:1}).forEach(function(c){
  var d=chD(c);if(d>alD(c.type=='in'?'ai':'ao'))return;
  var p=Q(c.partyId);
  h+='<div class="al" style="background:'+(c.type=='in'?'#c93434':'#16854a')+'" onclick="go(\''+(c.type=='in'?'chin':'chout')+'\')">🔔 چک '+(c.type=='in'?'دریافتی':'پرداختی')+(c.no?' شماره '+esc(c.no):'')+' — '+f(c.amount)+(p?' — '+esc(p.name):'')+' — '+(d<0?f(Math.abs(d))+' روز از سررسید گذشته':d==0?'امروز سررسید است':f(d)+' روز مانده')+'</div>';
 });
 return h;
}
function vChq(t){
 var L=(db.cheques||[]).filter(function(c){return c.type==t}).sort(function(a,b){return a.date<b.date?-1:1}),sum=0;
 L.forEach(function(c){if(c.status!='done')sum+=c.amount});
 var nm=t=='in'?'دریافتی':'پرداختی',col=t=='in'?'var(--er)':'var(--ok)';
 return '<div class="row"><button class="btn" onclick="editChq(\'\',\''+t+'\')">+ چک '+nm+' جدید</button><div class="card" style="margin:0;border-color:'+col+'"><span class="mu">جمع چک‌های '+nm+' در انتظار</span> <b>'+f(sum)+'</b></div></div><div class="card sc"><table><tr><th>سررسید</th><th>زمان</th><th>شماره</th><th>بانک</th><th>طرف‌حساب</th><th>مبلغ</th><th>وضعیت</th><th></th></tr>'+L.map(function(c){
  var d=chD(c),pt=Q(c.partyId),done=c.status=='done',hot=!done&&d<=alD(t=='in'?'ai':'ao');
  return '<tr style="'+(hot?'background:'+(t=='in'?'#c9343420':'#16854a20'):'')+'"><td>'+jd(c.date)+'</td><td>'+(done?'-':d<0?f(Math.abs(d))+' روز گذشته':d==0?'امروز':f(d)+' روز مانده')+'</td><td>'+esc(c.no)+'</td><td>'+esc(c.bank)+'</td><td>'+(pt?esc(pt.name):'-')+'</td><td>'+f(c.amount)+'</td><td>'+(done?(t=='in'?'وصول شد':'پرداخت شد'):'در انتظار')+'</td><td>'+(done?'<button class="btn s g" onclick="chqDone(\''+c.id+'\',0)">بازگردانی</button>':'<button class="btn s" onclick="chqDone(\''+c.id+'\',1)">'+(t=='in'?'وصول شد':'پرداخت شد')+'</button>')+' <button class="btn s g" onclick="editChq(\''+c.id+'\')">ویرایش</button> <button class="btn s r" onclick="delChq(\''+c.id+'\')">حذف</button></td></tr>'}).join('')+'</table>'+(L.length?'':'<p class="mu">چکی ثبت نشده.</p>')+'</div>';
}
function editChq(id,t){
 var c=id?db.cheques.find(function(x){return x.id==id}):{type:t,no:'',bank:'',amount:0,date:today(),partyId:'',note:''};
 var pts=db.parties.map(function(p){return '<option value="'+p.id+'"'+(p.id==c.partyId?' selected':'')+'>'+esc(p.name)+'</option>'}).join('');
 modal('<h3>'+(id?'ویرایش':'ثبت')+' چک '+(c.type=='in'?'دریافتی':'پرداختی')+'</h3><div class="row"><div><label>شماره چک / صیاد</label><input id="cn" value="'+esc(c.no)+'"></div><div><label>بانک</label><input id="cb" value="'+esc(c.bank)+'"></div></div><div class="row"><div><label>مبلغ</label><input id="ca" type="number" value="'+c.amount+'"></div><div><label>تاریخ سررسید (شمسی)</label><input id="cd" dir="ltr" placeholder="۱۴۰۵/۰۸/۲۵" value="'+jd(c.date)+'"></div></div><label>'+(c.type=='in'?'دریافت از':'پرداخت به')+'</label><select id="cp"><option value="">—</option>'+pts+'</select><label>توضیحات</label><input id="cm" value="'+esc(c.note)+'"><div class="row" style="margin-top:10px"><button class="btn" onclick="saveChq(\''+(id||'')+'\',\''+c.type+'\')">ذخیره</button><button class="btn g" onclick="closeM()">انصراف</button></div>');
}
function saveChq(id,t){
 var o={type:t,no:$('#cn').value.trim(),bank:$('#cb').value.trim(),amount:+$('#ca').value||0,date:jIso($('#cd').value),partyId:$('#cp').value,note:$('#cm').value.trim()};
 if(!o.date||!o.amount){alert('مبلغ و تاریخ سررسید شمسی (مثل ۱۴۰۵/۰۸/۲۵) لازم است');return}
 db.cheques=db.cheques||[];
 if(id){Object.assign(db.cheques.find(function(x){return x.id==id}),o)}else{o.id=uid();o.status='pending';db.cheques.push(o)}
 save();closeM();render();
}
function chqDone(id,v){var q=db.cheques.find(function(x){return x.id==id});q.status=v?'done':'pending';if(v)q.doneAt=today();else delete q.doneAt;save();render()}
function delChq(id){if(confirm('این چک حذف شود؟')){db.cheques=db.cheques.filter(function(x){return x.id!=id});save();render()}}
function editRef(id){var p=Q(id);modal('<h3>معرف '+esc(p.name)+'</h3><label>نام و نام خانوادگی معرف</label><input id="rn" value="'+esc(p.rf)+'"><label>شماره معرف</label><input id="rp" dir="ltr" value="'+esc(p.rp)+'"><div class="row" style="margin-top:10px"><button class="btn" onclick="saveRef(\''+id+'\')">ذخیره</button><button class="btn g" onclick="closeM()">انصراف</button></div>')}
function saveRef(id){var p=Q(id);p.rf=$('#rn').value.trim();p.rp=$('#rp').value.trim();save();closeM();render()}
function proExp(p){return (p.created||0)+864e5}
function valid(p){
 if(p.status=='done')return 'به فاکتور فروش شماره '+p.invNo+' تبدیل شد';
 var l=proExp(p)-Date.now();
 return l<=0?'مهلت اعتبار (۲۴ ساعت) تمام شده':'اعتبار ۲۴ ساعته تا '+jdt(proExp(p))+' — '+f(Math.ceil(l/36e5))+' ساعت مانده';
}
function vPro(){
 var L=(db.proformas||[]).slice().sort(function(a,b){return b.created-a.created});
 if(!L.length)return '';
 return '<div class="card sc"><b>پیش‌فاکتورها</b><table><tr><th>شماره</th><th>تاریخ</th><th>مشتری</th><th>مبلغ</th><th>اعتبار</th><th></th></tr>'+L.map(function(p){
  var c=Q(p.partyId),done=p.status=='done',ex=!done&&proExp(p)<=Date.now();
  return '<tr><td>'+p.no+'</td><td>'+jd(p.date)+'</td><td>'+(c?esc(c.name):'-')+'</td><td>'+f(tot(p))+'</td><td class="'+(done?'in':ex?'out':'')+'">'+(done?'صادر شد (فاکتور '+p.invNo+')':ex?'منقضی':f(Math.ceil((proExp(p)-Date.now())/36e5))+' ساعت مانده')+'</td><td><button class="btn s g" onclick="printInv(\''+p.id+'\')">چاپ / ارسال</button> '+(done?'':'<button class="btn s" onclick="editPro(\''+p.id+'\')">ویرایش / صدور فاکتور</button> '+(ex?'<button class="btn s g" onclick="extPro(\''+p.id+'\')">تمدید ۲۴ساعته</button> ':''))+'<button class="btn s r" onclick="delPro(\''+p.id+'\')">حذف</button></td></tr>'}).join('')+'</table></div>';
}
function editPro(id){
 ed=id?JSON.parse(JSON.stringify(db.proformas.find(function(x){return x.id==id}))):{id:null,no:(db.proformas||[]).reduce(function(a,x){return Math.max(a,x.no)},0)+1,date:today(),created:Date.now(),partyId:'',items:[{pid:'',qty:1,price:0}],discount:0,paid:0,note:''};
 ed.pro=true;ed.type='sell';showEd();
}
function savePro(fin){
 if(fin&&hksInvoiceBlocked()){alert('تا زمان رفع و تأیید تعارض‌های همگام‌سازی، صدور فاکتور نهایی مجاز نیست.');return}
 ed.items=ed.items.filter(function(x){return x.pid});
 if(!ed.partyId){alert('مشتری را انتخاب کنید');return}
 if(!ed.items.length){alert('حداقل یک کالا لازم است');return}
 db.proformas=db.proformas||[];
 var p={id:ed.id||uid(),no:ed.no,date:ed.date,created:ed.created||Date.now(),partyId:ed.partyId,items:ed.items,discount:ed.discount||0,note:ed.note||'',status:'open'};
 if(fin){
  if(proExp(p)<=Date.now()&&!confirm('مهلت اعتبار این پیش‌فاکتور تمام شده است. با همین قیمت‌ها فاکتور نهایی صادر شود؟'))return;
  var inv={id:uid(),no:db.invoices.reduce(function(a,i){return Math.max(a,i.no)},0)+1,type:'sell',date:today(),partyId:p.partyId,items:JSON.parse(JSON.stringify(p.items)),discount:p.discount,paid:0,note:p.note,fromPro:p.no};
  var c=calc(db.invoices.concat([inv])),neg=negStock(c);
  if(neg.length&&db.accounting.blockNegative){alert('موجودی منفی مجاز نیست: '+neg.map(function(k){return P(k)?P(k).name:k}).join('، '));return}
 if(neg.length&&!confirm('موجودی منفی می‌شود برای: '+neg.map(function(k){return P(k)?P(k).name:k}).join('، ')+'\nادامه می‌دهید؟'))return;
  db.invoices.push(inv);p.status='done';p.invNo=inv.no;
 }
 var i=db.proformas.findIndex(function(x){return x.id==p.id});
 if(i>=0)db.proformas[i]=p;else db.proformas.push(p);
 save();closeM();render();
}
function extPro(id){db.proformas.find(function(x){return x.id==id}).created=Date.now();save();render()}
function delPro(id){if(confirm('این پیش‌فاکتور حذف شود؟')){db.proformas=db.proformas.filter(function(x){return x.id!=id});save();render()}}
function pad(n){return(n<10?'0':'')+n}
function pd(s){return String(s).replace(/\d/g,function(d){return '۰۱۲۳۴۵۶۷۸۹'.charAt(d)})}
function g2j(gy,gm,gd){
 var gdm=[0,31,59,90,120,151,181,212,243,273,304,334],jy;
 if(gy>1600){jy=979;gy-=1600}else{jy=0;gy-=621}
 var gy2=gm>2?gy+1:gy;
 var days=365*gy+Math.floor((gy2+3)/4)-Math.floor((gy2+99)/100)+Math.floor((gy2+399)/400)-80+gd+gdm[gm-1];
 jy+=33*Math.floor(days/12053);days%=12053;
 jy+=4*Math.floor(days/1461);days%=1461;
 if(days>365){jy+=Math.floor((days-1)/365);days=(days-1)%365}
 var jm,jd;
 if(days<186){jm=1+Math.floor(days/31);jd=1+days%31}else{jm=7+Math.floor((days-186)/30);jd=1+(days-186)%30}
 return [jy,jm,jd];
}
function j2g(jy,jm,jd){
 var gy;
 if(jy>979){gy=1600;jy-=979}else{gy=621}
 var days=365*jy+Math.floor(jy/33)*8+Math.floor(((jy%33)+3)/4)+78+jd+(jm<7?(jm-1)*31:((jm-7)*30)+186);
 gy+=400*Math.floor(days/146097);days%=146097;
 if(days>36524){days--;gy+=100*Math.floor(days/36524);days%=36524;if(days>=365)days++}
 gy+=4*Math.floor(days/1461);days%=1461;
 if(days>365){gy+=Math.floor((days-1)/365);days=(days-1)%365}
 var gd=days+1,sal=[0,31,((gy%4==0&&gy%100!=0)||gy%400==0)?29:28,31,30,31,30,31,31,30,31,30,31],gm;
 for(gm=0;gm<13;gm++){if(gd<=sal[gm])break;gd-=sal[gm]}
 return [gy,gm,gd];
}
function jIso(v){
 v=String(v||'').trim().replace(/[۰-۹]/g,function(c){return '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)}).replace(/[٠-٩]/g,function(c){return '٠١٢٣٤٥٦٧٨٩'.indexOf(c)});
 var m=v.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);if(!m)return null;
 var y=+m[1],mo=+m[2],d=+m[3];if(y<1200||y>1600||mo<1||mo>12||d<1||d>(mo<7?31:30))return null;
 var g=j2g(y,mo,d),back=g2j(g[0],g[1],g[2]);if(back[0]!==y||back[1]!==mo||back[2]!==d)return null;
 return g[0]+'-'+pad(g[1])+'-'+pad(g[2]);
}
function dateFilterHtml(kind,from,to){return '<div class="card"><b>فیلتر تاریخ شمسی</b><div class="row"><div><label>از تاریخ</label><input dir="ltr" inputmode="numeric" placeholder="۱۴۰۵/۰۱/۰۱" value="'+(from?jd(from):'')+'" onchange="setDateFilter(\''+kind+'\',\'from\',this.value)"></div><div><label>تا تاریخ</label><input dir="ltr" inputmode="numeric" placeholder="۱۴۰۵/۱۲/۲۹" value="'+(to?jd(to):'')+'" onchange="setDateFilter(\''+kind+'\',\'to\',this.value)"></div></div><button class="btn s g" onclick="clearDateFilter(\''+kind+'\')">پاک‌کردن فیلتر تاریخ</button></div>'}
function setDateFilter(kind,side,value){var v=value?jIso(value):'';if(value&&!v){alert('تاریخ شمسی معتبر وارد کنید؛ نمونه: ۱۴۰۵/۰۸/۲۵');render();return}if(kind==='journal'){if(side==='from')journalFrom=v;else journalTo=v}else{if(side==='from')trialFrom=v;else trialTo=v}var a=kind==='journal'?journalFrom:trialFrom,b=kind==='journal'?journalTo:trialTo;if(a&&b&&a>b){alert('تاریخ شروع نباید بعد از تاریخ پایان باشد.');if(kind==='journal'){if(side==='from')journalFrom='';else journalTo=''}else{if(side==='from')trialFrom='';else trialTo=''}}render()}
function clearDateFilter(kind){if(kind==='journal'){journalFrom='';journalTo=''}else{trialFrom='';trialTo=''}render()}
function inDateRange(date,from,to){return (!from||date>=from)&&(!to||date<=to)}
function jdt(ms){var d=new Date(ms);return jd(d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()))+' ساعت '+pd(pad(d.getHours())+':'+pad(d.getMinutes()))}
function setD(el){var v=jIso(el.value);if(!v){alert('تاریخ را به شکل شمسی مثل ۱۴۰۵/۰۸/۲۵ وارد کنید');el.value=jd(ed.date);return}ed.date=v;el.value=jd(v)}
function invText(i){
 var p=Q(i.partyId),t=tot(i),sub=t+(i.discount||0),L=[];
 L.push(INV.t1+' — '+INV.t2);
 L.push((i.created?'پیش‌فاکتور':i.type=='buy'?'فاکتور خرید':'فاکتور فروش')+' شماره '+pd(i.no)+' — تاریخ '+jd(i.date));
 if(i.created)L.push(valid(i));
 L.push((i.type=='buy'?'تأمین‌کننده':'مشتری')+': '+(p?p.name:'-'));
 L.push('------------');
 i.items.forEach(function(x,k){var q=P(x.pid);L.push(pd(k+1)+') '+(q?q.name:'')+' | '+f(x.qty)+(q&&q.unit?' '+q.unit:'')+' × '+f(x.price)+' = '+f(x.qty*x.price))});
 L.push('------------');
 L.push('جمع کالاها: '+f(sub));
 if(i.discount)L.push('تخفیف: '+f(i.discount));
 L.push('مبلغ نهایی: '+f(t));
 if(!i.created){L.push('پرداخت‌شده: '+f(i.paid));L.push('مانده: '+f(t-(i.paid||0)))}
 L.push('');L.push('آدرس: '+INV.addr);L.push('تلفن: '+INV.tel.join(' - '));L.push(INV.ft);
 return L.join('\n');
}
function shareInv(id,k){
 var i=db.invoices.find(function(x){return x.id==id})||(db.proformas||[]).find(function(x){return x.id==id}),p=Q(i.partyId),tx=invText(i);
 var ph=String(p&&p.phone||'').replace(/[۰-۹]/g,function(c){return '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)}).replace(/\D/g,'');
 if(ph.indexOf('09')==0&&ph.length==11)ph='98'+ph.slice(1);
 var open2=function(u){var a=document.createElement('a');a.href=u;a.target='_blank';a.rel='noopener';document.body.appendChild(a);a.click();a.remove()};
 var cp=function(){if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(tx).then(function(){alert('متن فاکتور کپی شد؛ در هر برنامه‌ای Paste کنید.')},function(){prompt('متن را کپی کنید:',tx)});else prompt('متن را کپی کنید:',tx)};
 if(k=='c')return cp();
 if(k=='s'){if(navigator.share)navigator.share({title:'فاکتور شماره '+i.no,text:tx}).catch(function(){});else cp();return}
 if(k=='w')return open2('https://wa.me/'+ph+'?text='+encodeURIComponent(tx));
 if(k=='m')return open2('sms:'+(ph?'+'+ph:'')+'?body='+encodeURIComponent(tx));
}
var INV_DEF=null;
function applyInv(){var o=db.set&&db.set.inv;if(o)for(var k in o)INV[k]=o[k]}
function setInv(k,v){db.set=db.set||{};db.set.inv=db.set.inv||{};db.set.inv[k]=k=='tel'?v.split(/[,،]\s*/).filter(Boolean):v;INV[k]=db.set.inv[k];save()}
function sendTx(tx,ph,k,title){
 ph=String(ph||'').replace(/[۰-۹]/g,function(c){return '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)}).replace(/\D/g,'');
 if(ph.indexOf('09')==0&&ph.length==11)ph='98'+ph.slice(1);
 var open2=function(u){var a=document.createElement('a');a.href=u;a.target='_blank';a.rel='noopener';document.body.appendChild(a);a.click();a.remove()};
 var cp=function(){if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(tx).then(function(){alert('متن کپی شد؛ در هر برنامه‌ای Paste کنید.')},function(){prompt('متن را کپی کنید:',tx)});else prompt('متن را کپی کنید:',tx)};
 if(k=='c')return cp();
 if(k=='s'){if(navigator.share)navigator.share({title:title,text:tx}).catch(function(){});else cp();return}
 if(k=='w')return open2('https://wa.me/'+ph+'?text='+encodeURIComponent(tx));
 if(k=='m')return open2('sms:'+(ph?'+'+ph:'')+'?body='+encodeURIComponent(tx));
}
var oe=null;
function ordHtml(o){
 var p=Q(o.partyId),nm=p?p.name:(o.cname||'-');
 return '<div class="iv"><div style="text-align:center;border-bottom:2px solid #000;padding-bottom:8px;margin-bottom:10px"><div style="font-size:26px;font-weight:700">'+esc(INV.t1)+'</div><div style="font-size:14px;margin-top:4px">'+esc(INV.t2)+'</div></div><div style="display:flex;justify-content:space-between;margin-bottom:6px"><span><b>سفارش خرید / درخواست کالا</b> شماره '+pd(o.no)+'</span><span>تاریخ: '+jd(o.date)+'</span></div><div style="margin-bottom:8px">به: '+esc(nm)+'</div><table style="width:100%;border-collapse:collapse"><tr><th>ردیف</th><th>نام کالا</th><th>تعداد</th><th>واحد</th></tr>'+o.items.map(function(x,k){return '<tr><td>'+pd(k+1)+'</td><td>'+esc(x.name)+'</td><td>'+f(x.qty)+'</td><td>'+esc(x.unit||'')+'</td></tr>'}).join('')+'</table>'+(o.note?'<div style="margin-top:8px">توضیحات: '+esc(o.note)+'</div>':'')+'<div style="margin-top:18px;border-top:1px solid #000;padding-top:8px;text-align:center;font-size:12px"><div style="font-weight:700">آدرس: '+esc(INV.addr)+'</div><div>تلفن: '+INV.tel.join(' — ')+'</div></div></div>';
}
function ordText(o){
 var p=Q(o.partyId),L=[];
 L.push(INV.t1+' — '+INV.t2);
 L.push('سفارش خرید / درخواست کالا شماره '+pd(o.no)+' — تاریخ '+jd(o.date));
 L.push('به: '+(p?p.name:(o.cname||'-')));
 L.push('------------');
 o.items.forEach(function(x,k){L.push(pd(k+1)+') '+x.name+' — '+f(x.qty)+(x.unit?' '+x.unit:''))});
 L.push('------------');
 if(o.note)L.push('توضیحات: '+o.note);
 L.push('آدرس: '+INV.addr);L.push('تلفن: '+INV.tel.join(' - '));
 return L.join('\n');
}
function vOrd(){
 var L=(db.orders||[]).slice().sort(function(a,b){return b.no-a.no});
 return '<div class="row"><button class="btn" onclick="editOrd()">+ سفارش خرید جدید</button></div><div class="card sc"><table><tr><th>شماره</th><th>تاریخ</th><th>شرکت</th><th>اقلام</th><th>وضعیت</th><th></th></tr>'+L.map(function(o){var p=Q(o.partyId),done=o.status=='done';return '<tr><td>'+pd(o.no)+'</td><td>'+jd(o.date)+'</td><td>'+esc(p?p.name:o.cname)+'</td><td>'+f(o.items.length)+'</td><td class="'+(done?'in':'')+'">'+(done?'دریافت شد':'در انتظار')+'</td><td><button class="btn s" onclick="printOrd(\''+o.id+'\')">چاپ / ارسال</button> <button class="btn s g" onclick="editOrd(\''+o.id+'\')">ویرایش</button> '+(done?'<button class="btn s g" onclick="ordDone(\''+o.id+'\',0)">بازگردانی</button>':'<button class="btn s g" onclick="ordToInv(\''+o.id+'\')">ثبت فاکتور خرید</button> <button class="btn s g" onclick="ordDone(\''+o.id+'\',1)">دریافت شد</button>')+' <button class="btn s r" onclick="delOrd(\''+o.id+'\')">حذف</button></td></tr>'}).join('')+'</table>'+(L.length?'':'<p class="mu">سفارشی ثبت نشده. کالاهای مورد نیاز و تعدادشان را بنویسید و برای شرکت بفرستید.</p>')+'</div>';
}
function editOrd(id){
 oe=id?JSON.parse(JSON.stringify(db.orders.find(function(x){return x.id==id}))):{id:null,no:(db.orders||[]).reduce(function(a,x){return Math.max(a,x.no)},0)+1,date:today(),partyId:'',cname:'',cph:'',items:[{name:'',qty:1,unit:'عدد'}],note:'',status:'open'};
 showOrd();
}
function setOD(el){var v=jIso(el.value);if(!v){alert('تاریخ را به شکل شمسی مثل ۱۴۰۵/۰۸/۲۵ وارد کنید');el.value=jd(oe.date);return}oe.date=v;el.value=jd(v)}
function showOrd(){
 var sup=db.parties.filter(function(p){return p.type=='supplier'});
 modal('<h3>سفارش خرید شماره '+pd(oe.no)+'</h3><datalist id="pl">'+db.products.map(function(p){return '<option value="'+esc(p.name)+'">'}).join('')+'</datalist><div class="row"><div><label>تاریخ (شمسی)</label><input dir="ltr" value="'+jd(oe.date)+'" onchange="setOD(this)"></div><div><label>شرکت / تأمین‌کننده</label><select onchange="oe.partyId=this.value"><option value="">— شرکت دیگر (نام را بنویسید) —</option>'+sup.map(function(p){return '<option value="'+p.id+'"'+(p.id==oe.partyId?' selected':'')+'>'+esc(p.name)+'</option>'}).join('')+'</select></div></div><div class="row"><div><label>نام شرکت (اگر در لیست نیست)</label><input value="'+esc(oe.cname)+'" oninput="oe.cname=this.value"></div><div><label>شماره تماس شرکت</label><input dir="ltr" value="'+esc(oe.cph)+'" oninput="oe.cph=this.value"></div></div><div class="sc"><table><tr><th>نام کالا</th><th>تعداد</th><th>واحد</th><th></th></tr>'+oe.items.map(function(x,i){return '<tr><td style="min-width:170px"><input list="pl" value="'+esc(x.name)+'" oninput="oe.items['+i+'].name=this.value"></td><td><input type="number" step="any" value="'+x.qty+'" oninput="oe.items['+i+'].qty=+this.value"></td><td><input value="'+esc(x.unit)+'" oninput="oe.items['+i+'].unit=this.value"></td><td><button class="btn s r" onclick="oe.items.splice('+i+',1);showOrd()">×</button></td></tr>'}).join('')+'</table></div><button class="btn s g" onclick="oe.items.push({name:\'\',qty:1,unit:\'عدد\'});showOrd()">+ ردیف</button><label>توضیحات</label><input value="'+esc(oe.note)+'" oninput="oe.note=this.value"><div class="row" style="margin-top:10px"><button class="btn" onclick="saveOrd(0)">ذخیره</button><button class="btn g" onclick="saveOrd(1)">ذخیره و چاپ / ارسال</button><button class="btn g" onclick="closeM()">انصراف</button></div>');
}
function saveOrd(pr){
 oe.items=oe.items.filter(function(x){return (x.name||'').trim()});
 if(!oe.items.length){alert('حداقل یک کالا بنویسید');return}
 if(!oe.partyId&&!(oe.cname||'').trim()){alert('شرکت را انتخاب کنید یا نامش را بنویسید');return}
 db.orders=db.orders||[];
 var i=db.orders.findIndex(function(x){return x.id==oe.id});
 if(oe.id&&i>=0)db.orders[i]=oe;else{oe.id=uid();db.orders.push(oe)}
 var id=oe.id;save();closeM();render();
 if(pr)printOrd(id);
}
function printOrd(id){
 var o=db.orders.find(function(x){return x.id==id}),h=ordHtml(o);
 $('#pv').innerHTML=h;
 modal(h+'<div class="row" style="margin-top:10px"><button class="btn" onclick="window.print()">چاپ / ذخیره PDF</button><button class="btn" onclick="shareOrd(\''+id+'\',\'s\')">ارسال</button><button class="btn g" onclick="shareOrd(\''+id+'\',\'w\')">واتساپ</button><button class="btn g" onclick="shareOrd(\''+id+'\',\'m\')">پیامک</button><button class="btn g" onclick="shareOrd(\''+id+'\',\'c\')">کپی متن</button><button class="btn g" onclick="closeM()">بستن</button></div>');
}
function shareOrd(id,k){var o=db.orders.find(function(x){return x.id==id}),p=Q(o.partyId);sendTx(ordText(o),(p&&p.phone)||o.cph,k,'سفارش خرید شماره '+o.no)}
function ordDone(id,v){db.orders.find(function(x){return x.id==id}).status=v?'done':'open';save();render()}
function delOrd(id){if(confirm('این سفارش حذف شود؟')){db.orders=db.orders.filter(function(x){return x.id!=id});save();render()}}
function ordToInv(id){
 var o=db.orders.find(function(x){return x.id==id}),miss=[],items=[];
 o.items.forEach(function(x){var p=db.products.find(function(q){return q.name.trim()==x.name.trim()});if(p)items.push({pid:p.id,qty:x.qty,price:0});else miss.push(x.name)});
 if(!items.length){alert('هیچ‌کدام از این اقلام در لیست کالاها نیست. ابتدا کالاها را در تب «کالاها» اضافه کنید.');return}
 if(miss.length&&!confirm('این اقلام در لیست کالاها نیستند و در فاکتور نمی‌آیند: '+miss.join('، ')+'\nادامه می‌دهید؟'))return;
 var sup=Q(o.partyId);
 ed={id:null,no:db.invoices.reduce(function(a,i){return Math.max(a,i.no)},0)+1,type:'buy',date:today(),partyId:sup?sup.id:'',items:items,discount:0,paid:0,note:'از سفارش خرید '+pd(o.no)};
 showEd();
}
function exp(){var a=document.createElement('a');a.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(db));a.download='hesabkade-backup.json';a.click()}
function imp(el){var r=new FileReader();r.onload=function(){try{db=JSON.parse(r.result);initAccounting();save();render()}catch(e){alert('فایل معتبر نیست')}};r.readAsText(el.files[0])}

/* ===================== حسابداری مرکزی - مرحله اول =====================
   داده‌های قبلی دست‌نخورده می‌مانند. واحد ذخیره مبالغ دفتر کل: ریال.
   ورودی فرم سند به تومان است و هنگام ذخیره به ریال تبدیل می‌شود.
*/
var ACCOUNTING_VERSION=1;
var ACCOUNT_SEED=[
 ['1000','دارایی‌ها','debit',0],['1100','صندوق','debit',1],['1110','صندوق اصلی','debit',2],
 ['1200','بانک‌ها','debit',1],['1210','حساب‌های بانکی','debit',2],['1300','تنخواه‌گردان','debit',1],['1310','تنخواه‌ها','debit',2],
 ['1400','حساب‌ها و اسناد دریافتنی','debit',1],['1410','بدهکاران تجاری','debit',2],['1420','اسناد دریافتنی','debit',2],
 ['1500','موجودی کالا','debit',1],['2000','بدهی‌ها','credit',0],['2100','حساب‌ها و اسناد پرداختنی','credit',1],['2110','بستانکاران تجاری','credit',2],['2120','اسناد پرداختنی','credit',2],
 ['3000','حقوق مالکانه','credit',0],['3100','سرمایه','credit',1],['3200','سود و زیان انباشته','credit',1],
 ['4000','درآمدها','credit',0],['4100','فروش کالا','credit',1],['4200','سایر درآمدها','credit',1],
 ['5000','بهای تمام‌شده','debit',0],['5100','بهای تمام‌شده کالای فروش‌رفته','debit',1],
 ['6000','هزینه‌ها','debit',0],['6100','هزینه‌های اداری و عمومی','debit',1],['6200','هزینه‌های فروش','debit',1],['6300','کارمزد بانکی','debit',1],['6400','مالیات و عوارض','debit',1],
 ['1440','مالیات و عوارض خرید (قابل استرداد)','debit',1],['2200','مالیات و عوارض فروش (پرداختنی)','credit',1],['3300','افتتاحیه و تعدیل مانده‌ها','credit',1],['4300','تخفیفات و برگشت از فروش','debit',1],['5300','تخفیفات خرید','credit',1]
];
function initAccounting(){
 db.accounting=db.accounting||{};var a=db.accounting;
 a.version=ACCOUNTING_VERSION;a.baseCurrency='IRR';a.displayCurrency=a.displayCurrency||'both';
 a.tax=a.tax||{enabled:false,rate:0,priceIncludesTax:false};
 a.accounts=a.accounts||[];a.journals=a.journals||[];
 ACCOUNT_SEED.forEach(function(x){if(!a.accounts.some(function(z){return z.code===x[0]}))a.accounts.push({id:'acc_'+x[0],code:x[0],name:x[1],nature:x[2],level:x[3],active:true,system:true,parentCode:x[3]?(x[3]==1?x[0].slice(0,1)+'000':x[0].slice(0,2)+'00'):''})});
 a.warehouses=a.warehouses||[{id:'wh_main',code:'WH-001',name:'انبار اصلی',active:true,default:true}];
 a.nextJournalNo=a.nextJournalNo||1;
 if(!a.migration){a.migration={createdAt:new Date().toISOString(),sourceKey:K,legacyDataPreserved:true};}
}
initAccounting();save();
function accMoney(rial){var toman=Number(rial||0)/10,ri=Number(rial||0);var mode=db.accounting.displayCurrency||'both';if(mode==='IRR')return f(ri)+' ریال';if(mode==='TOMAN')return f(toman)+' تومان';return '<span class="money-dual">'+f(toman)+' تومان<br><small class="mu">'+f(ri)+' ریال</small></span>'}
function accById(id){return db.accounting.accounts.find(function(a){return a.id===id})}
function activeAccounts(){return db.accounting.accounts.filter(function(a){return a.active!==false&&a.level>0})}
function journalTotals(j){return (j.lines||[]).reduce(function(t,l){t.debit+=Number(l.debit||0);t.credit+=Number(l.credit||0);return t},{debit:0,credit:0})}
function vJournal(){
 var list=db.accounting.journals.filter(function(j){return inDateRange(j.date,journalFrom,journalTo)}).slice().sort(function(a,b){return b.no-a.no});
 var sum=list.reduce(function(t,j){if(j.status==='void')return t;var z=journalTotals(j);t.d+=z.debit;t.c+=z.credit;return t},{d:0,c:0});
 return dateFilterHtml('journal',journalFrom,journalTo)+'<div class="row"><button class="btn" onclick="newJournal()">+ ثبت سند حسابداری</button><button class="btn g" onclick="go(\'accounts\')">مشاهده کدینگ حساب‌ها</button></div><div class="accounting-note">تاریخ اسناد با تقویم شمسی ثبت می‌شود؛ تاریخ دلخواه هر سند را می‌توانید هنگام ثبت تعیین کنید و فهرست اسناد را بر اساس بازه شمسی فیلتر کنید. تمام مبالغ اسناد در پایگاه داده به ریال ذخیره می‌شوند. مبلغی که در فرم وارد می‌کنید تومان است؛ سامانه آن را به ریال تبدیل می‌کند. اسناد ثبت‌شده در این مرحله قابل حذف یا ویرایش مستقیم نیستند تا سابقه مالی مخدوش نشود.</div><div class="grid" style="margin-top:10px"><div class="card stat"><span>تعداد اسناد</span><b>'+f(list.length)+'</b></div><div class="card stat"><span>جمع بدهکار اسناد</span><b>'+accMoney(sum.d)+'</b></div><div class="card stat"><span>جمع بستانکار اسناد</span><b>'+accMoney(sum.c)+'</b></div></div><div class="card sc"><table><tr><th>شماره</th><th>تاریخ</th><th>شرح</th><th>مرجع</th><th>بدهکار</th><th>بستانکار</th><th>وضعیت</th></tr>'+list.map(function(j){var z=journalTotals(j);return '<tr><td>'+pd(j.no)+'</td><td>'+jd(j.date)+'</td><td>'+esc(j.description)+'</td><td>'+esc(j.reference||'-')+'</td><td>'+accMoney(z.debit)+'</td><td>'+accMoney(z.credit)+'</td><td class="'+(j.status==='void'?'out':'in')+'">'+(j.status==='void'?'ابطال‌شده':(j.auto?'خودکار':'ثبت‌شده'))+'</td></tr>'}).join('')+'</table>'+(list.length?'':'<p class="mu">هنوز سند حسابداری ثبت نشده است.</p>')+'</div>';
}
function newJournal(){
 var lines=[{accountId:'',debit:'',credit:''},{accountId:'',debit:'',credit:''}];
 function draw(){
  var opts='<option value="">انتخاب حساب...</option>'+activeAccounts().map(function(a){return '<option value="'+a.id+'">'+a.code+' — '+esc(a.name)+'</option>'}).join('');
  var rows=lines.map(function(l,i){var op=opts.replace('<option value="'+l.accountId+'">','<option value="'+l.accountId+'" selected>');return '<div class="jline"><select onchange="journalDraft['+i+'].accountId=this.value">'+op+'</select><div><label>بدهکار (تومان)</label><input type="number" min="0" step="1" value="'+l.debit+'" oninput="journalDraft['+i+'].debit=this.value;journalPreview()"></div><div><label>بستانکار (تومان)</label><input type="number" min="0" step="1" value="'+l.credit+'" oninput="journalDraft['+i+'].credit=this.value;journalPreview()"></div><button class="btn s r" onclick="journalDraft.splice('+i+',1);newJournalRedraw()">×</button></div>'}).join('');
  modal('<h3>ثبت سند حسابداری شماره '+pd(db.accounting.nextJournalNo)+'</h3><div class="row"><div><label>تاریخ سند (شمسی)</label><input id="jDate" dir="ltr" inputmode="numeric" value="'+jd(today())+'" placeholder="۱۴۰۵/۰۸/۲۵" required></div><div><label>شماره مرجع (اختیاری)</label><input id="jRef" placeholder="شماره فاکتور یا رسید"></div></div><label>شرح سند</label><input id="jDesc" placeholder="شرح روشن و قابل پیگیری عملیات مالی"><div class="row"><b>ردیف‌های سند</b><button class="btn s g" onclick="journalDraft.push({accountId:\'\',debit:\'\',credit:\'\'});newJournalRedraw()">+ افزودن ردیف</button></div><div id="journalRows">'+rows+'</div><div id="journalSum" class="accounting-note"></div><div class="row" style="margin-top:10px"><button class="btn" onclick="saveJournal()">ثبت قطعی سند</button><button class="btn g" onclick="closeM()">انصراف</button></div>');
  journalPreview();
 }
 window.journalDraft=lines;window.newJournalRedraw=function(){var d=$('#jDate')&&$('#jDate').value,r=$('#jRef')&&$('#jRef').value,x=$('#jDesc')&&$('#jDesc').value;draw();if($('#jDate'))$('#jDate').value=d||jd(today());if($('#jRef'))$('#jRef').value=r||'';if($('#jDesc'))$('#jDesc').value=x||''};draw();
}
function journalPreview(){var d=0,c=0;(window.journalDraft||[]).forEach(function(l){d+=(+l.debit||0)*10;c+=(+l.credit||0)*10});var e=$('#journalSum');if(e)e.innerHTML='جمع بدهکار: '+accMoney(d)+' &nbsp; | &nbsp; جمع بستانکار: '+accMoney(c)+'<br>'+(d===c&&d>0?'<b class="in">سند متوازن است.</b>':'<b class="out">سند هنوز تراز نیست.</b>')}
function saveJournal(){
 var date=jIso($('#jDate').value),desc=$('#jDesc').value.trim(),ref=$('#jRef').value.trim(),raw=window.journalDraft||[];
 if(!date){alert('تاریخ شمسی معتبر وارد کنید.');return}if(!desc){alert('شرح سند الزامی است.');return}
 var lines=raw.map(function(l){return {accountId:l.accountId,debit:Math.round((+l.debit||0)*10),credit:Math.round((+l.credit||0)*10)}}).filter(function(l){return l.accountId&&(l.debit>0||l.credit>0)});
 if(lines.length<2){alert('حداقل دو ردیف حساب‌دار لازم است.');return}
 if(lines.some(function(l){return !accById(l.accountId)||(l.debit>0&&l.credit>0)})){alert('هر ردیف باید یک حساب و فقط یکی از ستون‌های بدهکار یا بستانکار داشته باشد.');return}
 var d=lines.reduce(function(a,l){return a+l.debit},0),c=lines.reduce(function(a,l){return a+l.credit},0);
 if(d!==c||d===0){alert('جمع بدهکار و بستانکار باید برابر و بزرگ‌تر از صفر باشد.');return}
 var j={id:uid(),no:db.accounting.nextJournalNo++,date:date,description:desc,reference:ref,createdAt:new Date().toISOString(),status:'posted',currency:'IRR',lines:lines};
 db.accounting.journals.push(j);save();closeM();render();
}
function vTrial(){
 var totals={};db.accounting.accounts.forEach(function(a){totals[a.id]={debit:0,credit:0}});
 db.accounting.journals.filter(function(j){return j.status==='posted'&&inDateRange(j.date,trialFrom,trialTo)}).forEach(function(j){(j.lines||[]).forEach(function(l){if(!totals[l.accountId])totals[l.accountId]={debit:0,credit:0};totals[l.accountId].debit+=l.debit||0;totals[l.accountId].credit+=l.credit||0})});
 var rows=db.accounting.accounts.slice().sort(function(a,b){return a.code.localeCompare(b.code)}),td=0,tc=0;
 return dateFilterHtml('trial',trialFrom,trialTo)+'<div class="card"><b>تراز آزمایشی بر اساس اسناد ثبت‌شده</b><p class="mu">این گزارش فقط اسناد ثبت‌شده در دفتر کل جدید را نشان می‌دهد؛ فاکتورها، دریافت/پرداخت‌ها، چک‌ها و موجودی اولیه کالا به‌صورت خودکار و بدون ثبت تکراری به اسناد حسابداری تبدیل می‌شوند.</p><button class="btn g" onclick="go(\'journal\')">بازگشت به اسناد</button></div><div class="card sc"><table><tr><th>کد</th><th>حساب</th><th>گردش بدهکار</th><th>گردش بستانکار</th><th>مانده بدهکار</th><th>مانده بستانکار</th></tr>'+rows.map(function(a){var z=totals[a.id]||{debit:0,credit:0},net=z.debit-z.credit,bd=Math.max(net,0),bc=Math.max(-net,0);td+=bd;tc+=bc;if(!z.debit&&!z.credit)return '';return '<tr><td class="acct-code">'+a.code+'</td><td>'+esc(a.name)+'</td><td>'+accMoney(z.debit)+'</td><td>'+accMoney(z.credit)+'</td><td>'+accMoney(bd)+'</td><td>'+accMoney(bc)+'</td></tr>'}).join('')+'</table><p><b>جمع مانده بدهکار: '+accMoney(td)+' | جمع مانده بستانکار: '+accMoney(tc)+'</b></p>'+(td===tc?'<span class="in">تراز برقرار است.</span>':'<span class="out">تراز برقرار نیست.</span>')+'</div>';
}
function vAccounts(){
 var a=db.accounting.accounts.slice().sort(function(x,y){return x.code.localeCompare(y.code)});
 return '<div class="row"><button class="btn" onclick="addAccount()">+ افزودن حساب تفصیلی</button><button class="btn g" onclick="go(\'journal\')">رفتن به اسناد حسابداری</button></div><div class="accounting-note">کدینگ اولیه شامل گروه‌های دارایی، بدهی، حقوق مالکانه، درآمد، بهای تمام‌شده و هزینه است. حساب‌های سیستمی پایه قابل حذف نیستند. حساب‌های تفصیلی را می‌توان برای صندوق‌ها، بانک‌ها، اشخاص و سایر موارد اضافه کرد.</div><div class="card sc"><table><tr><th>کد</th><th>عنوان حساب</th><th>ماهیت</th><th>سطح</th><th>نوع</th></tr>'+a.map(function(x){return '<tr><td class="acct-code">'+x.code+'</td><td>'+esc(x.name)+'</td><td>'+ (x.nature==='debit'?'بدهکار':'بستانکار')+'</td><td>'+['گروه','کل','معین','تفصیلی'][x.level]+'</td><td>'+(x.system?'سیستمی':'تعریف‌شده')+'</td></tr>'}).join('')+'</table></div>';
}
function addAccount(){
 var parents=db.accounting.accounts.filter(function(a){return a.level<3&&a.active!==false});
 modal('<h3>افزودن حساب تفصیلی</h3><label>حساب والد</label><select id="acParent">'+parents.map(function(a){return '<option value="'+a.code+'">'+a.code+' — '+esc(a.name)+'</option>'}).join('')+'</select><label>کد حساب (یکتا)</label><input id="acCode" placeholder="مثلاً 111001"><label>عنوان حساب</label><input id="acName"><label>ماهیت</label><select id="acNature"><option value="debit">بدهکار</option><option value="credit">بستانکار</option></select><div class="row"><button class="btn" onclick="saveAccount()">ذخیره حساب</button><button class="btn g" onclick="closeM()">انصراف</button></div>');
}
function saveAccount(){var parent=$('#acParent').value,code=$('#acCode').value.trim(),name=$('#acName').value.trim(),nature=$('#acNature').value;if(!/^\d{4,12}$/.test(code)||!name){alert('کد عددی ۴ تا ۱۲ رقمی و عنوان حساب لازم است.');return}if(db.accounting.accounts.some(function(a){return a.code===code})){alert('این کد قبلاً استفاده شده است.');return}var p=db.accounting.accounts.find(function(a){return a.code===parent});db.accounting.accounts.push({id:'acc_'+code,code:code,name:name,nature:nature,level:3,parentCode:parent,active:true,system:false});save();closeM();render()}

/* ===== ثبت خودکار اسناد از عملیات (idempotent: هر عملیات یک سند با کلید یکتا) ===== */
function accByCode(c){return db.accounting.accounts.find(function(a){return a.code===c})}
function partyAcc(pid){var A=db.accounting.accounts,a=A.find(function(x){return x.partyId===pid}),p=Q(pid);if(a){if(p&&a.name!==p.name)a.name=p.name;return a}if(!p)return null;var base=p.type=='customer'?'1410':'2110',n=A.filter(function(x){return x.parentCode===base&&x.level===3}).length+1,code=base+('0000'+n).slice(-4);while(accByCode(code)){n++;code=base+('0000'+n).slice(-4)}a={id:'acc_'+code,code:code,name:p.name,nature:p.type=='customer'?'debit':'credit',level:3,parentCode:base,active:true,system:false,partyId:pid};A.push(a);return a}
function postAuto(){
 var A=db.accounting;if(!A||!A.accounts||!db.invoices)return;
 var want={},c=calc(db.invoices),C=accByCode;
 function add(key,date,desc,ref,ls){
  var lines=[];ls.forEach(function(l){if(!l[0])return;var d=Math.round((l[1]||0)*10),k=Math.round((l[2]||0)*10);if(d||k)lines.push({accountId:l[0].id,debit:d,credit:k})});
  var dd=0,cc=0;lines.forEach(function(l){dd+=l.debit;cc+=l.credit});
  if(lines.length<2||(!dd&&!cc))return;
  var df=dd-cc;if(df&&Math.abs(df)<=10){for(var i=lines.length-1;i>=0;i--){if(df>0&&lines[i].credit){lines[i].credit+=df;break}if(df<0&&lines[i].debit){lines[i].debit-=df;break}}}
  want[key]={date:date,description:desc,reference:ref,lines:lines};
 }
 var inv=C('1500'),cash=C('1110'),bank=C('1210'),rec=C('1420'),pay=C('2120');
 var op=0;db.products.forEach(function(p){op+=(p.oq||0)*(p.oc||0)});
 if(op>0){A.openingDate=A.openingDate||today();add('open:stock',A.openingDate,'موجودی اولیه کالاها','افتتاحیه',[[inv,op,0],[C('3300'),0,op]])}
 db.invoices.forEach(function(i){
  if(i.pro||!i.items||!Q(i.partyId))return;var S=function(ls){return i.ret?ls.map(function(l){return [l[0],l[2],l[1]]}):ls},pa=partyAcc(i.partyId),t=tot(i),tx=invTax(i),paid=Math.min(+i.paid||0,t),d=+i.discount||0,gross=invBase(i)+d,ref='فاکتور '+i.no,base0=gross-(i.taxIncl?tx:0),ia=i.ret?(c.cg[i.id]||0):base0,va=base0-ia;
  if(i.type=='sell'){var cost=c.cg[i.id]||0;
   add('inv:'+i.id,i.date,(i.ret?'برگشت از ':'')+'فاکتور فروش شماره '+i.no,ref,S([[pa,t-paid,0],[cash,paid,0],[C('4300'),d,0],[C('4100'),0,gross-(i.taxIncl?tx:0)],[C('2200'),0,tx],[C('5100'),cost,0],[inv,0,cost]]));
  }else add('inv:'+i.id,i.date,(i.ret?'برگشت از ':'')+'فاکتور خرید شماره '+i.no,ref,S([[inv,ia,0],[C('5300'),va>0?va:0,va<0?-va:0],[C('1440'),tx,0],[C('5300'),0,d],[pa,0,t-paid],[cash,0,paid]]));
 });
 db.payments.forEach(function(y){var p=Q(y.partyId);if(!p||!y.amount)return;var pa=partyAcc(y.partyId),a=Math.abs(y.amount),cu=p.type=='customer',ref=y.note||'';
  if(y.amount>0)add('pay:'+y.id,y.date,(cu?'دریافت از ':'پرداخت به ')+p.name,ref,cu?[[cash,a,0],[pa,0,a]]:[[pa,a,0],[cash,0,a]]);
  else add('pay:'+y.id,y.date,'ثبت دستی بدهی '+p.name,ref,cu?[[pa,a,0],[C('3300'),0,a]]:[[C('3300'),a,0],[pa,0,a]]);
 });
 (db.cheques||[]).forEach(function(q){if(!Q(q.partyId))return;var pa=partyAcc(q.partyId),a=+q.amount||0,cin=q.type=='in',ref='چک '+(q.no||''),n=cin?rec:pay;
  add('chq:'+q.id,q.date,'ثبت چک '+(cin?'دریافتی':'پرداختی')+' '+(q.no||''),ref,cin?[[n,a,0],[pa,0,a]]:[[pa,a,0],[n,0,a]]);
  if(q.status=='done')add('chqd:'+q.id,q.doneAt||q.date,'وصول/پرداخت چک '+(q.no||''),ref,cin?[[bank,a,0],[n,0,a]]:[[n,a,0],[bank,0,a]]);
 });
 var now=new Date().toISOString();
 Object.keys(want).forEach(function(k){var w=want[k],j=A.journals.find(function(x){return x.key===k}),sig=JSON.stringify([w.date,w.description,w.lines]);
  if(!j){A.journals.push({id:uid(),no:A.nextJournalNo++,key:k,auto:true,date:w.date,description:w.description,reference:w.reference,createdAt:now,status:'posted',currency:'IRR',lines:w.lines});return}
  if(JSON.stringify([j.date,j.description,j.lines])!==sig||j.status!=='posted'){j.history=(j.history||[]).concat([{at:now,date:j.date,lines:j.lines}]).slice(-5);j.date=w.date;j.description=w.description;j.reference=w.reference;j.lines=w.lines;j.status='posted';delete j.voidedAt}});
 A.journals.forEach(function(j){if(j.auto&&!want[j.key]&&j.status==='posted'){j.status='void';j.voidedAt=now}});
}

/* ===== چندانباره و انتقال بین انبار ===== */
function dwh(){return (db.accounting.warehouses.find(function(w){return w.default})||{}).id||'wh_main'}
function whOpts(sel){return db.accounting.warehouses.filter(function(w){return w.active!==false}).map(function(w){return '<option value="'+w.id+'"'+((sel||dwh())==w.id?' selected':'')+'>'+esc(w.name)+'</option>'}).join('')}
function negStock(c){var r={};Object.keys(c.st).forEach(function(k){if(c.st[k]<-1e-9)r[k]=1;var w=c.stw[k]||{};Object.keys(w).forEach(function(x){if(w[x]<-1e-9)r[k]=1})});return Object.keys(r)}
function addWh(){var n=$('#whn').value.trim();if(!n)return;var A=db.accounting;A.warehouses.push({id:'wh_'+uid(),code:'WH-'+('000'+(A.warehouses.length+1)).slice(-3),name:n,active:true,default:false});save();render()}
function addXfer(){var fr=$('#xf').value,to=$('#xt').value,p=$('#xp').value,q=+$('#xq').value;if(fr==to||!p||!(q>0)){alert('انبار مبدا و مقصد باید متفاوت، و کالا و تعداد معتبر باشد');return}
 db.transfers=db.transfers||[];db.transfers.push({id:uid(),no:db.transfers.reduce(function(a,x){return Math.max(a,x.no)},0)+1,date:jIso($('#xd').value)||today(),from:fr,to:to,items:[{pid:p,qty:q}],note:$('#xn').value.trim()});
 var neg=negStock(calc(db.invoices));
 if(neg.length&&db.accounting.blockNegative){db.transfers.pop();alert('موجودی انبار مبدا کافی نیست');return}
 if(neg.length&&!confirm('موجودی منفی می‌شود. ادامه می‌دهید؟')){db.transfers.pop();return}
 save();render()}
function delXfer(id){if(confirm('این انتقال حذف شود؟')){db.transfers=db.transfers.filter(function(x){return x.id!=id});save();render()}}
function vXfer(){
 var A=db.accounting,W=A.warehouses.filter(function(w){return w.active!==false}),c=calc(db.invoices),wn=function(id){var w=A.warehouses.find(function(x){return x.id==id});return w?esc(w.name):'-'},pn=function(id){return P(id)?esc(P(id).name):'-'};
 return '<div class="card"><b>انبارها</b><div class="row"><input id="whn" placeholder="نام انبار جدید"><button class="btn" onclick="addWh()">+ افزودن انبار</button></div></div>'+
 '<div class="card sc"><b>موجودی به تفکیک انبار</b><table><tr><th>کالا</th>'+W.map(function(w){return '<th>'+esc(w.name)+'</th>'}).join('')+'<th>جمع</th></tr>'+db.products.map(function(p){return '<tr><td>'+esc(p.name)+'</td>'+W.map(function(w){var q=(c.stw[p.id]||{})[w.id]||0;return '<td class="'+(q<0?'out':'')+'">'+f(q)+'</td>'}).join('')+'<td>'+f(c.st[p.id]||0)+'</td></tr>'}).join('')+'</table></div>'+
 '<div class="card"><b>انتقال کالا بین انبارها</b><div class="row"><div><label>از انبار</label><select id="xf">'+whOpts()+'</select></div><div><label>به انبار</label><select id="xt">'+whOpts(W[1]&&W[1].id)+'</select></div></div><div class="row"><div><label>کالا</label><select id="xp">'+db.products.map(function(p){return '<option value="'+p.id+'">'+esc(p.name)+'</option>'}).join('')+'</select></div><div><label>تعداد</label><input id="xq" type="number" step="any"></div><div><label>تاریخ</label><input id="xd" dir="ltr" value="'+jd(today())+'"></div></div><label>توضیح</label><input id="xn"><div class="row" style="margin-top:8px"><button class="btn" onclick="addXfer()">ثبت انتقال</button></div></div>'+
 '<div class="card sc"><table><tr><th>شماره</th><th>تاریخ</th><th>کالا</th><th>تعداد</th><th>از</th><th>به</th><th></th></tr>'+(db.transfers||[]).slice().reverse().map(function(t){return '<tr><td>'+t.no+'</td><td>'+jd(t.date)+'</td><td>'+pn(t.items[0].pid)+'</td><td>'+f(t.items[0].qty)+'</td><td>'+wn(t.from)+'</td><td>'+wn(t.to)+'</td><td><button class="btn s r" onclick="delXfer(\''+t.id+'\')">حذف</button></td></tr>'}).join('')+'</table></div>';
}

/* ===== گزارش‌های مالی (مبتنی بر اسناد ثبت‌شده دفتر کل) ===== */
var repKind='bs',repFrom='',repTo='',repAcc='';
var REPS=[['bs','ترازنامه'],['pl','سود و زیان'],['led','دفتر کل / معین / اشخاص'],['debt','بدهکاران و بستانکاران'],['tax','مالیات'],['trade','خرید و فروش']];
function repGrp(c){return c.slice(0,2)+'00'}
function repSum(fromD,toD,filt){var m={};db.accounting.journals.forEach(function(j){if(j.status!=='posted'||!inDateRange(j.date,fromD,toD))return;(j.lines||[]).forEach(function(l){var a=accById(l.accountId);if(!a||(filt&&!filt(a)))return;var x=m[a.code]=m[a.code]||{a:a,d:0,c:0};x.d+=l.debit;x.c+=l.credit})});return m}
function repPL(){var m=repSum(repFrom,repTo),g={4:{},5:{},6:{}},t={4:0,5:0,6:0};Object.keys(m).forEach(function(k){var f=k[0];if(!g[f])return;var v=f=='4'?m[k].c-m[k].d:m[k].d-m[k].c,gk=repGrp(k);g[f][gk]=(g[f][gk]||0)+v;t[f]+=v});return {g:g,inc:t[4],cost:t[5],exp:t[6],gross:t[4]-t[5],net:t[4]-t[5]-t[6]}}
function repBS(){var m=repSum('',repTo),g={1:{},2:{},3:{}},t={1:0,2:0,3:0,pl:0};Object.keys(m).forEach(function(k){var f=k[0],d=m[k].d-m[k].c,gk=repGrp(k);if(f=='1'){g[1][gk]=(g[1][gk]||0)+d;t[1]+=d}else if(f=='2'||f=='3'){g[f][gk]=(g[f][gk]||0)-d;t[f]-=d}else t.pl-=d});return {g:g,assets:t[1],liab:t[2],eq:t[3],pl:t.pl,diff:t[1]-t[2]-t[3]-t.pl}}
function repDebt(){var m=repSum('',repTo,function(a){return a.partyId}),deb=[],cre=[];Object.keys(m).forEach(function(k){var v=m[k].d-m[k].c;if(v>0)deb.push([m[k].a.name,v]);else if(v<0)cre.push([m[k].a.name,-v])});return {deb:deb,cre:cre,td:deb.reduce(function(a,x){return a+x[1]},0),tc:cre.reduce(function(a,x){return a+x[1]},0)}}
function repTax(){var rows=[],col=0,paid=0;db.accounting.journals.forEach(function(j){if(j.status!=='posted'||!inDateRange(j.date,repFrom,repTo))return;var c=0,p=0;(j.lines||[]).forEach(function(l){var a=accById(l.accountId);if(a&&a.code==='2200')c+=l.credit-l.debit;if(a&&a.code==='1440')p+=l.debit-l.credit});if(c||p){rows.push({j:j,c:c,p:p});col+=c;paid+=p}});return {rows:rows,col:col,paid:paid,net:col-paid}}
function repLedger(a){var pre=accPrefix(a),from=repFrom,open=0,rows=[];db.accounting.journals.forEach(function(j){if(j.status!=='posted')return;(j.lines||[]).forEach(function(l){var x=accById(l.accountId);if(!x||accPrefix2(x).indexOf(pre)!==0)return;if(from&&j.date<from)open+=l.debit-l.credit;else if(inDateRange(j.date,'',repTo))rows.push({j:j,d:l.debit,c:l.credit})})});rows.sort(function(x,y){return x.j.date<y.j.date?-1:x.j.date>y.j.date?1:x.j.no-y.j.no});return {open:open,rows:rows}}
function accPrefix(a){return a.level<=0?a.code[0]:a.level==1?a.code.slice(0,2):a.level==2?a.code.slice(0,3):a.code}
function accPrefix2(a){return a.code}
function bm(v){return accMoney(Math.abs(v))+' <small class="mu">'+(v>=0?'بد':'بس')+'</small>'}
function setRepDate(side,v){var d=v?jIso(v):'';if(v&&!d){alert('تاریخ شمسی معتبر وارد کنید.');return}if(side=='f')repFrom=d;else repTo=d;render()}
function printRep(){var pv=$('#pv');pv.innerHTML='<div dir="rtl">'+$('#repbody').innerHTML+'</div>';window.print()}
function vRep(){
 var A=db.accounting,h='<div class="row">'+REPS.map(function(r){return '<button class="btn s '+(repKind==r[0]?'':'g')+'" onclick="repKind=\''+r[0]+'\';render()">'+r[1]+'</button>'}).join('')+'</div><div class="card"><div class="row"><div><label>از تاریخ (شمسی)</label><input dir="ltr" value="'+(repFrom?jd(repFrom):'')+'" onchange="setRepDate(\'f\',this.value)"></div><div><label>تا تاریخ (شمسی)</label><input dir="ltr" value="'+(repTo?jd(repTo):'')+'" onchange="setRepDate(\'t\',this.value)"></div><button class="btn g" onclick="printRep()">چاپ</button></div></div><div id="repbody" class="card sc">',
 gr=function(g,f){return Object.keys(g[f]).sort().map(function(k){var a=accByCode(k);return '<tr><td>'+esc(a?a.name:k)+'</td><td>'+accMoney(g[f][k])+'</td></tr>'}).join('')},
 per='<p class="mu">'+(repFrom?'از '+jd(repFrom)+' ':'')+(repTo?'تا '+jd(repTo):'')+'</p>';
 if(repKind=='bs'){var b=repBS();h+='<b>ترازنامه '+esc(db.name)+'</b>'+per+'<table><tr><th colspan=2>دارایی‌ها</th></tr>'+gr(b.g,1)+'<tr><th>جمع دارایی‌ها</th><th>'+accMoney(b.assets)+'</th></tr><tr><th colspan=2>بدهی‌ها</th></tr>'+gr(b.g,2)+'<tr><th>جمع بدهی‌ها</th><th>'+accMoney(b.liab)+'</th></tr><tr><th colspan=2>حقوق مالکانه</th></tr>'+gr(b.g,3)+'<tr><td>سود (زیان) انباشته</td><td>'+accMoney(b.pl)+'</td></tr><tr><th>جمع بدهی و حقوق مالکانه</th><th>'+accMoney(b.liab+b.eq+b.pl)+'</th></tr></table>'+(b.diff===0?'<span class="in">ترازنامه متوازن است.</span>':'<span class="out">اختلاف: '+accMoney(b.diff)+'</span>')+'<p class="mu">ترازنامه تجمعی تا تاریخ انتخابی است.</p>'}
 else if(repKind=='pl'){var p=repPL();h+='<b>صورت سود و زیان</b>'+per+'<table><tr><th colspan=2>درآمدها</th></tr>'+gr(p.g,4)+'<tr><th>درآمد خالص</th><th>'+accMoney(p.inc)+'</th></tr><tr><th colspan=2>بهای تمام‌شده</th></tr>'+gr(p.g,5)+'<tr><th>سود ناخالص</th><th>'+accMoney(p.gross)+'</th></tr><tr><th colspan=2>هزینه‌ها</th></tr>'+gr(p.g,6)+'<tr><th>سود (زیان) خالص</th><th class="'+(p.net<0?'out':'in')+'">'+accMoney(p.net)+'</th></tr></table>'}
 else if(repKind=='led'){var accs=A.accounts.filter(function(a){return a.level>0}).sort(function(x,y){return x.code.localeCompare(y.code)}),a=accByCode(repAcc)||accs[0];h+='<label>حساب</label><select onchange="repAcc=this.value;render()">'+accs.map(function(x){return '<option value="'+x.code+'"'+(a&&x.code==a.code?' selected':'')+'>'+x.code+' — '+esc(x.name)+'</option>'}).join('')+'</select>';if(a){var L=repLedger(a),run=L.open;h+='<b>گردش حساب '+esc(a.name)+'</b>'+per+'<table><tr><th>تاریخ</th><th>سند</th><th>شرح</th><th>بدهکار</th><th>بستانکار</th><th>مانده</th></tr>'+(repFrom?'<tr><td colspan=5>مانده از قبل</td><td>'+bm(L.open)+'</td></tr>':'')+L.rows.map(function(r){run+=r.d-r.c;return '<tr><td>'+jd(r.j.date)+'</td><td>'+pd(r.j.no)+'</td><td>'+esc(r.j.description)+'</td><td>'+(r.d?accMoney(r.d):'')+'</td><td>'+(r.c?accMoney(r.c):'')+'</td><td>'+bm(run)+'</td></tr>'}).join('')+'</table><p><b>مانده پایانی: '+bm(run)+'</b></p>'}}
 else if(repKind=='debt'){var d=repDebt(),t=function(L){return '<table><tr><th>نام</th><th>مبلغ</th></tr>'+L.map(function(x){return '<tr><td>'+esc(x[0])+'</td><td>'+accMoney(x[1])+'</td></tr>'}).join('')+'</table>'};h+='<b>بدهکاران</b>'+t(d.deb)+'<p><b>جمع: '+accMoney(d.td)+'</b></p><b>بستانکاران</b>'+t(d.cre)+'<p><b>جمع: '+accMoney(d.tc)+'</b></p><p class="mu">مانده‌ها از دفتر کل و تجمعی تا تاریخ انتخابی است.</p>'}
 else if(repKind=='tax'){var x=repTax();h+='<b>گزارش مالیات و عوارض</b>'+per+'<table><tr><th>تاریخ</th><th>شرح</th><th>مالیات فروش (دریافتی)</th><th>مالیات خرید (پرداختی)</th></tr>'+x.rows.map(function(r){return '<tr><td>'+jd(r.j.date)+'</td><td>'+esc(r.j.description)+'</td><td>'+accMoney(r.c)+'</td><td>'+accMoney(r.p)+'</td></tr>'}).join('')+'<tr><th colspan=2>جمع</th><th>'+accMoney(x.col)+'</th><th>'+accMoney(x.paid)+'</th></tr></table><p><b>'+(x.net>=0?'مالیات قابل پرداخت: ':'مالیات قابل استرداد: ')+accMoney(Math.abs(x.net))+'</b></p>'}
 else{var T={};db.invoices.forEach(function(i){if(i.pro||!inDateRange(i.date,repFrom,repTo))return;var k=i.type+(i.ret?'r':'');T[k]=T[k]||{n:0,t:0};T[k].n++;T[k].t+=tot(i)});var nm={sell:'فروش',sellr:'برگشت از فروش',buy:'خرید',buyr:'برگشت از خرید'};h+='<b>گزارش خرید و فروش (تومان)</b>'+per+'<table><tr><th>نوع</th><th>تعداد</th><th>مبلغ کل</th></tr>'+Object.keys(nm).map(function(k){var v=T[k]||{n:0,t:0};return '<tr><td>'+nm[k]+'</td><td>'+f(v.n)+'</td><td>'+f(v.t)+'</td></tr>'}).join('')+'</table><p><b>فروش خالص: '+f((T.sell||{t:0}).t-(T.sellr||{t:0}).t)+' | خرید خالص: '+f((T.buy||{t:0}).t-(T.buyr||{t:0}).t)+'</b></p>'}
 return h+'</div>';
}

/* ===== سرور مرکزی حساب‌کده: ورود با حساب کاربری و همگام‌سازی (hk-sync.js) ===== */
var hks=window.HKSync?HKSync.create({getDb:function(){return db},storage:localStorage,onApplied:function(){save();if(tab=='sync')render()}}):null,hksMsg='',hksBusy=false;
function vHks(){
 if(!hks)return '';
 var s=hks.status(),h='<div class="card"><b>اتصال حساب و همگام‌سازی حساب‌کده</b><p class="mu">اتصال حساب اختیاری است. برنامه بدون اینترنت و بدون اتصال حساب روی همین دستگاه کار می‌کند؛ اطلاعات ابتدا در پایگاه داده محلی ذخیره می‌شود و پس از اتصال اینترنت به فضای اختصاصی حساب شما در سرور حساب‌کده همگام می‌شود. هیچ اطلاعات حسابداری در سرویس ایمیل ذخیره نمی‌شود.</p>';
 if(!s.loggedIn){
  h+='<label>نشانی سرور حساب‌کده</label><input id="hksUrl" dir="ltr" placeholder="https://api.example.com" value="'+esc(s.url||'')+'"><label>نشانی Gmail</label><input id="hksEmail" type="email" dir="ltr" autocomplete="email" placeholder="name@gmail.com" value="'+esc(s.pendingEmail||s.email||'')+'"><div class="row" style="margin-top:8px"><button class="btn" '+(hksBusy?'disabled':'')+' onclick="hksRequestCode()">ارسال کد تأیید به ایمیل</button></div>';
  if(s.pendingEmail)h+='<label>کد تأیید ۶ رقمی</label><input id="hksCode" inputmode="numeric" maxlength="6" autocomplete="one-time-code" dir="ltr" placeholder="123456"><div class="row"><button class="btn g" '+(hksBusy?'disabled':'')+' onclick="hksVerifyCode()">تأیید Gmail و اتصال حساب</button></div><p class="mu">کد به '+esc(s.pendingEmail)+' ارسال شده و ۱۰ دقیقه اعتبار دارد.</p>';
  h+='<p class="mu">پس از تأیید، برای این Gmail فضای داده مستقل ایجاد یا بازیابی می‌شود. کد تأیید فقط برای اثبات مالکیت ایمیل است و رمز عبور ذخیره نمی‌شود.</p>';
  if(s.pending)h+='<p class="mu">'+s.pending+' تغییر ارسال‌نشده روی این دستگاه حفظ شده است.</p>';
 }else{
  h+='<p>حساب متصل: <b dir="ltr">'+esc(s.email)+'</b></p><p class="mu">سرور: '+esc(s.url)+' | منتظر ارسال: '+s.pending+' | تعارض: '+s.conflicts.length+' | ردشده: '+s.rejected+(s.lastSync?' | آخرین همگام‌سازی: '+new Date(s.lastSync).toLocaleString('fa-IR'):'')+'</p><div class="row"><button class="btn" '+(hksBusy?'disabled':'')+' onclick="hksSync()">'+(hksBusy?'در حال همگام‌سازی…':'همگام‌سازی اکنون')+'</button><button class="btn g" onclick="hks.logout();render()">خروج از حساب</button></div><p class="mu">تغییرات آفلاین روی دستگاه می‌مانند و پس از اتصال اینترنت ارسال می‌شوند. در اتصال اولیه، رکوردهای متفاوت محلی و سرور بدون بازنویسی خودکار به‌عنوان تعارض نمایش داده می‌شوند.</p>';
 }
 if(s.lastError)h+='<p class="out">'+esc(s.lastError)+'</p>';if(hksMsg)h+='<p class="mu">'+esc(hksMsg)+'</p>';
 h+=s.conflicts.map(function(c){var raw='';try{raw=c.op.payload?JSON.stringify(JSON.parse(c.op.payload),null,2):JSON.stringify({id:c.op.entity_id},null,2)}catch(e){raw=String(c.op.payload||'{}')}return '<div class="card" style="border:1px solid var(--rd,#c33)"><b>تعارض: '+esc(c.op.entity)+' / '+esc(c.op.entity_id)+'</b><p class="mu">'+esc(c.reason)+'. نسخه سرور دست‌نخورده می‌ماند. می‌توانید نسخه محلی را اصلاح و ارسال کنید یا نسخه سرور را نگه دارید.</p><label>اصلاح دستی نسخه محلی (JSON)</label><textarea id="hksConflict_'+esc(c.op.op_id)+'" rows="8" dir="ltr" style="font-family:monospace;direction:ltr;text-align:left">'+esc(raw)+'</textarea><div class="row"><button class="btn" onclick="hksEditConflict(\''+c.op.op_id+'\')">تأیید اصلاح و ارسال به سرور</button><button class="btn g" onclick="hksResolve(\''+c.op.op_id+'\',\'server\')">نگه‌داشتن نسخه سرور</button><button class="btn" onclick="hksResolve(\''+c.op.op_id+'\',\'mine\')">ارسال نسخه فعلی من</button></div></div>'}).join('');
 return h+'</div>'}
function hksRequestCode(){
 if(hksBusy)return;var url=$('#hksUrl').value,email=$('#hksEmail').value;hksBusy=true;render();
 hks.requestCode(url,email).then(function(){hksMsg='کد تأیید ارسال شد. صندوق ورودی و پوشه هرزنامه را بررسی کنید.'}).catch(function(e){hksMsg='ارسال کد انجام نشد: '+(e.message||e)}).then(function(){hksBusy=false;render()})
}
function hksVerifyCode(){
 if(hksBusy)return;hksBusy=true;var email=$('#hksEmail').value,code=$('#hksCode').value;render();
 hks.verifyCode(email,code).then(function(){hksMsg='حساب تأیید شد؛ همگام‌سازی آغاز می‌شود.';return hks.sync()}).catch(function(e){hksMsg='تأیید یا همگام‌سازی انجام نشد: '+(e.message||e)}).then(function(){hksBusy=false;render()})
}
function hksSync(){if(hksBusy)return;hksBusy=true;render();hks.sync().then(function(){hksBusy=false;render()},function(e){hksBusy=false;hksMsg=String(e.message||e);render()})}
var hksTimer=null;function scheduleHksSync(){if(!hks||!hks.status().loggedIn||!navigator.onLine)return;clearTimeout(hksTimer);hksTimer=setTimeout(function(){if(!document.hidden)hksSync()},1800)}
function hksInvoiceBlocked(){if(!hks)return false;var st=hks.status();return !!(st.conflicts&&st.conflicts.length)||!!st.conflictResolutionPending}
function hksEditConflict(id){var el=$('#hksConflict_'+id);if(!el){hksMsg='کادر اصلاح تعارض پیدا نشد.';render();return}var data;try{data=JSON.parse(el.value)}catch(e){alert('ساختار JSON معتبر نیست؛ لطفاً متن اصلاح‌شده را بررسی کنید.');return}hks.updateConflict(id,data).then(function(){return hks.resolve(id,'mine')}).then(function(){hksMsg='اصلاح ثبت شد؛ در انتظار تأیید سرور…';render();hksSync()},function(e){hksMsg='اصلاح تعارض انجام نشد: '+String(e.message||e);render()})}
function hksResolve(id,ch){if(ch==='server'&&!confirm('نسخه محلی این رکورد با نسخه سرور جایگزین می‌شود.'))return;hks.resolve(id,ch).then(function(){render();if(ch==='mine')hksSync()},function(e){hksMsg=String(e.message||e);render()})}
setInterval(function(){if(hks&&hks.status().loggedIn&&navigator.onLine&&!hksBusy)hksSync()},120000);
window.addEventListener('online',function(){if(hks&&hks.status().loggedIn&&!hksBusy)hksSync()});

render();
