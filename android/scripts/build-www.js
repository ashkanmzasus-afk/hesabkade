// node scripts/build-www.js <مسیر index.html بسته PWA>  → ساخت پوشه www برای Capacitor
const fs=require('fs'),path=require('path');
const src=process.argv[2]||'../pwa/index.html',root=path.join(__dirname,'..'),www=path.join(root,'www');
let h=fs.readFileSync(src,'utf8');
const scripts=[...h.matchAll(/<script>([\s\S]*?)<\/script>/g)];
const app=scripts.find(m=>m[1].includes("var K='anbar_db_v1'"));
if(!app)throw new Error('اسکریپت اصلی برنامه پیدا نشد');
const pwa=scripts.find(m=>m[1].includes('serviceWorker'));
fs.rmSync(www,{recursive:true,force:true});fs.mkdirSync(path.join(www,'js'),{recursive:true});
fs.writeFileSync(path.join(www,'js/app.js'),app[1]);
h=h.replace(app[0],'<script src="js/hk-store.js"></script><script src="js/hk-schema.js"></script><script src="js/hk-boot.js"></script>');
if(pwa)h=h.replace(pwa[0],'');                       // در APK نیازی به service worker نیست
h=h.replace(/<div id="pwaBar"[\s\S]*?<\/div>\s*/,'').replace(/<link rel="manifest"[^>]*>\s*/,'');
// Google Drive در APK فعال است؛ ورود اندروید از افزونه بومی Credential Manager انجام می‌شود.
h=h.replace('<script src="hk-sync.js"></script>','').replace('<script src="js/hk-schema.js">','<script src="js/hk-sync.js"></script><script src="js/hk-schema.js">');fs.writeFileSync(path.join(www,'index.html'),h);
fs.copyFileSync(path.join(root,'src/js/hk-store.js'),path.join(www,'js/hk-store.js'));
fs.copyFileSync(path.join(root,'src/js/hk-boot.js'),path.join(www,'js/hk-boot.js'));
fs.writeFileSync(path.join(www,'js/hk-schema.js'),'HKStore.SCHEMA='+JSON.stringify(fs.readFileSync(path.join(root,'db/sqlite-schema.sql'),'utf8'))+';');
fs.copyFileSync(path.join(path.dirname(src),'hk-sync.js'),path.join(www,'js/hk-sync.js'));
fs.copyFileSync(path.join(path.dirname(src),'hk-gdrive.js'),path.join(www,'hk-gdrive.js'));
h=h.replace('<script src="hk-sync.js"></script>','');
fs.cpSync(path.join(path.dirname(src),'icons'),path.join(www,'icons'),{recursive:true});
fs.copyFileSync(path.join(root,'..','pwa','logo-hesabkade-transparent.svg'),path.join(www,'logo-hesabkade-transparent.svg'));
console.log('www آماده شد:',fs.readdirSync(www).join(', '));
