// آزمون مسیر ورود بومی گوگل در APK؛ هیچ اتصال واقعی به گوگل انجام نمی‌شود.
const fs=require('fs'),vm=require('vm'),path=require('path'),cp=require('child_process');
let fails=0;const ok=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);if(!c)fails++};
const src=fs.readFileSync(path.join(__dirname,'../android/pwa-source/hk-gdrive.js'),'utf8');
const calls={init:0,login:0,logout:0,options:null,config:null};
const plugin={
 initialize:async c=>{calls.init++;calls.config=c},
 login:async o=>{calls.login++;calls.options=o;return {provider:'google',result:{accessToken:{token:'native-access-token',expires:new Date(Date.now()+3600000).toISOString()},profile:{email:'owner@example.com'}}}},
 logout:async()=>{calls.logout++}
};
const store={};
const sandbox={
 Capacitor:{isNativePlatform:()=>true,getPlatform:()=> 'android',Plugins:{SocialLogin:plugin}},
 localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>store[k]=v,removeItem:k=>delete store[k]},
 fetch:async(url)=>({ok:true,status:200,json:async()=>({email:'owner@example.com'})}),
 Date,Math,Promise,JSON,Error,encodeURIComponent,setTimeout,clearTimeout,console
};
sandbox.globalThis=sandbox;
vm.createContext(sandbox);vm.runInContext(src,sandbox);
const Drive=sandbox.HKDrive;
(async()=>{
 const gd=Drive.create({storage:sandbox.localStorage,defaultClientId:'1234567890-abcdefg.apps.googleusercontent.com',merge3:(b,l,r)=>({data:l,conflicts:[]}),fetch:sandbox.fetch,getDb:()=>({}),setDb:()=>{}});
 const st=await gd.connect();
 ok('Android uses native SocialLogin and does not load browser GIS',calls.init===1&&calls.login===1);
 ok('Web Client ID is passed to the native Credential Manager setup',calls.config.google.webClientId==='1234567890-abcdefg.apps.googleusercontent.com');
 ok('Drive appData and email scopes are requested',calls.options.options.scopes.includes('https://www.googleapis.com/auth/drive.appdata')&&calls.options.options.scopes.includes('https://www.googleapis.com/auth/userinfo.email'));
 ok('native access token is adapted to the existing Drive engine',st.connected&&st.email==='owner@example.com'&&gd._token().access_token==='native-access-token');
 gd.disconnect();await new Promise(r=>setImmediate(r));
 ok('disconnect clears native Google sign-in state',calls.logout===1&&!gd.status().connected);
 // Test the idempotent Android MainActivity patch generated after `cap add android`.
 const androidRoot=path.resolve(__dirname,'../android'),javaDir=path.join(androidRoot,'app/src/main/java/ir/webaidev/hesabkade');
 fs.mkdirSync(javaDir,{recursive:true});
 const javaFile=path.join(javaDir,'MainActivity.java');
 try{
  fs.writeFileSync(javaFile,'package ir.webaidev.hesabkade;\nimport com.getcapacitor.BridgeActivity;\npublic class MainActivity extends BridgeActivity {}\n');
  cp.execFileSync(process.execPath,[path.join(androidRoot,'scripts/patch-social-login-activity.js')],{cwd:androidRoot});
  const patched=fs.readFileSync(javaFile,'utf8');
  ok('MainActivity receives the native Google authorization result handler',patched.includes('implements ModifiedMainActivityForSocialLoginPlugin')&&patched.includes('handleGoogleLoginIntent'));
  cp.execFileSync(process.execPath,[path.join(androidRoot,'scripts/patch-social-login-activity.js')],{cwd:androidRoot});
  ok('MainActivity patch is safe to run more than once',fs.readFileSync(javaFile,'utf8').match(/handleGoogleLoginIntent/g).length===1);
 }finally{fs.rmSync(path.join(androidRoot,'app'),{recursive:true,force:true})}
 console.log(fails?'FAILURES '+fails:'ALL OK');process.exit(fails?1:0);
})().catch(e=>{console.log('FAIL exception '+(e&&e.stack||e));process.exit(1)});
