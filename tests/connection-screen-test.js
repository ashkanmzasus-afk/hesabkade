const fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.resolve(__dirname,'..');
const files=['android/pwa-source/index.html','pwa/index.html','app/hesabkade.html'];
let failures=0;
function check(name,condition){console.log((condition?'PASS ':'FAIL ')+name);if(!condition)failures++}
for(const file of files){
 const html=fs.readFileSync(path.join(root,file),'utf8');
 check(file+': Drive/Gmail sign-in removed',!/(Google Drive|HKDrive|hk-gdrive\.js|gdrive|accounts\.google\.com\/gsi)/i.test(html));
 check(file+': exactly the three connection sections are wired',html.includes('function vSync(){return vSyncOld()+vHks()+vRequest()}')&&html.includes('اتصال شبکه داخلی (LAN)')&&html.includes('۲. اتصال به هاست حساب‌کده')&&html.includes('۳. درخواست اتصال شرکت'));
 check(file+': request targets the official email',html.includes('mailto:heesabkade@gmail.com')&&html.includes('reqCompany')&&html.includes('reqPerson')&&html.includes('reqPhone')&&html.includes('reqEmail')&&html.includes('reqNotes'));
 check(file+': hosted login is fixed to official API and requires issued credentials',html.includes("HK_API_URL='https://api.heesabkade.ir'")&&html.includes("hks.login(url,$('#hksU').value.trim(),$('#hksP').value,'')")&&!html.includes('id="hksC"'));
 check(file+': LAN sync logic retained',html.includes("syncApi('/api/status')")&&html.includes("syncApi('/api/snapshot')")&&html.includes('function syncRun()')&&html.includes('function syncPull()'));
 const inline=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(x=>x[1]).filter(x=>x.trim());
 for(let i=0;i<inline.length;i++){try{new vm.Script(inline[i],{filename:file+':inline-'+i})}catch(e){console.error('Syntax error',file,i,e.message);failures++}}
}
const pwa=fs.readFileSync(path.join(root,'pwa/index.html'),'utf8');
const android=fs.readFileSync(path.join(root,'android/pwa-source/index.html'),'utf8');
check('PWA source and Android source are byte-identical',pwa===android);
const sw=fs.readFileSync(path.join(root,'pwa/sw.js'),'utf8');
const swAndroid=fs.readFileSync(path.join(root,'android/pwa-source/sw.js'),'utf8');
check('PWA cache version is bumped and Drive asset is absent',sw.includes('hesabkade-v8')&&sw.includes('./icons/icon-192.png')&&sw.includes('./icons/icon-512.png')&&!sw.includes('hk-gdrive.js'));
check('PWA and Android service workers are identical',sw===swAndroid);
const build=fs.readFileSync(path.join(root,'android/scripts/build-www.js'),'utf8');
check('Android build no longer bundles Google Drive',!/(hk-gdrive\.js|Google Drive)/i.test(build));
const pkg=JSON.parse(fs.readFileSync(path.join(root,'android/package.json'),'utf8'));
check('Native Google social-login plugin removed',!pkg.dependencies['@capgo/capacitor-social-login']&&!pkg.scripts['android:sync'].includes('patch-social-login'));
const sync=fs.readFileSync(path.join(root,'android/pwa-source/hk-sync.js'),'utf8');
try{new vm.Script(sync,{filename:'hk-sync.js'});check('Host sync client syntax valid',true)}catch(e){check('Host sync client syntax valid',false);console.error(e.message)}
console.log(failures?'FAILURES '+failures:'ALL CONNECTION CHECKS PASSED');
process.exit(failures?1:0);
