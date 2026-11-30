/* راه‌انداز: در اپ اندروید داده را از SQLite می‌خواند، آینه localStorage را می‌سازد، سپس برنامه را اجرا می‌کند. */
(function(){
 var KEY=HKStore.KEY,cap=window.Capacitor,native=!!(cap&&cap.isNativePlatform&&cap.isNativePlatform());
 function run(){var s=document.createElement('script');s.src='js/app.js';
  s.onload=function(){if(!native)return;var P=cap.Plugins; /* دانلود data-URL در WebView کار نمی‌کند؛ پشتیبان از طریق Share */
   window.exp=function(){var name='hesabkade-backup-'+new Date().toISOString().slice(0,10)+'.json';
    P.Filesystem.writeFile({path:name,data:JSON.stringify(db),directory:'CACHE',encoding:'utf8'}).then(function(r){return P.Share.share({title:'پشتیبان حساب‌کده',url:r.uri})}).catch(function(e){alert('خطا در پشتیبان‌گیری: '+e)})}};
  document.body.appendChild(s)}
 if(!native){run();return}
 var st=null,chain=Promise.resolve(),timer=null,last=null;
 function flush(){clearTimeout(timer);var v=last;if(v==null)return chain;last=null;chain=chain.then(function(){return HKStore.persist(st,JSON.parse(v))}).catch(function(e){console.error('SQLite persist',e);window.__hkSaveError=String(e)});return chain}
 function fail(e){document.body.innerHTML='<div style="padding:24px;font:16px Tahoma;direction:rtl"><b>خطا در بازکردن پایگاه داده</b><p>اطلاعات شما پاک نشده است. برنامه را ببندید و دوباره باز کنید.</p><pre dir="ltr" style="white-space:pre-wrap">'+String(e)+'</pre></div>'}
 HKStore.capacitorDriver(cap.Plugins.CapacitorSQLite).then(HKStore.open).then(function(s){st=s;
  var local=localStorage.getItem(KEY);
  /* آینه localStorage فقط وقتی جلوتر است که پیش از ذخیره در SQLite برنامه بسته شده باشد */
  if(local&&HKStore.djb(local)!==st.lastHash){var o;try{o=JSON.parse(local)}catch(e){o=null}
   if(o)return HKStore.persist(st,o,{noOutbox:!st.lastHash})}
  return HKStore.load(st).then(function(db){if(db)localStorage.setItem(KEY,JSON.stringify(db))});
 }).then(function(){
  var orig=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){orig.call(this,k,v);if(k===KEY){last=v;clearTimeout(timer);timer=setTimeout(flush,300)}};
  document.addEventListener('visibilitychange',function(){if(document.hidden)flush()});
  window.addEventListener('pagehide',flush);
  if(cap.Plugins.App)cap.Plugins.App.addListener('pause',flush);
  window.hkStore={state:function(){return st},flush:flush,pending:function(){return HKStore.pending(st)}};
  run();
 }).catch(fail);
})();
