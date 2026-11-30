// Google Drive شبیه‌سازی‌شده در حافظه برای آزمون‌ها (فقط بخش appDataFolder)
function fakeDrive(){
 const D={file:null,calls:[],hooks:{},fail:null,tokenRevoked:false};
 D.fetch=async(url,o)=>{
  o=o||{};const method=o.method||'GET',auth=(o.headers||{}).Authorization||'';D.calls.push(method+' '+url.replace('https://www.googleapis.com',''));
  const res=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>{if(body===undefined)throw new Error('no body');return JSON.parse(JSON.stringify(body))}});
  if(D.fail&&D.fail(method,url,auth)){return res(D.failStatus||500,{error:{message:'x'}})}
  if(!auth.startsWith('Bearer tok-'))return res(401,{error:{message:'bad token'}});
  const who=auth.slice('Bearer tok-'.length);
  if(url.includes('/oauth2/v3/userinfo'))return res(200,{email:who});
  if(method==='GET'&&url.includes('/drive/v3/files?')&&url.includes('spaces=appDataFolder')){return res(200,{files:D.file?[{id:'F1',version:String(D.file.version),modifiedTime:'2026-11-23T10:00:00Z'}]:[]})}
  if(url.includes('alt=media')){if(!D.file)return res(404,{error:{message:'nf'}});const c=D.file.content;return {ok:true,status:200,json:async()=>JSON.parse(c)}}
  if(method==='GET'&&url.includes('/drive/v3/files/F1')){if(!D.file)return res(404,{error:{message:'nf'}});return res(200,{id:'F1',version:String(D.file.version),trashed:!!D.file.trashed})}
  if(method==='POST'&&url.includes('uploadType=multipart')){
   if(!url.includes('appDataFolder')&&!o.body.includes('"parents":["appDataFolder"]'))return res(400,{});
   if(D.file)D.dupCreate=(D.dupCreate||0)+1;
   const parts=o.body.split(/--hk[a-z0-9]+/i).filter(p=>p.includes('Content-Type'));const json=parts[1].split('\r\n\r\n')[1].replace(/\r\n$/,'');
   D.file={version:1,content:json};return res(200,{id:'F1',version:'1'})}
  if(method==='PATCH'&&url.includes('uploadType=media')){
   if(D.hooks.beforePatch){const h=D.hooks.beforePatch;D.hooks.beforePatch=null;h()}
   D.file={version:D.file.version+1,content:o.body};
   if(D.hooks.afterPatch){const h=D.hooks.afterPatch;D.hooks.afterPatch=null;h()}
   return res(200,{id:'F1',version:String(D.file.version)})}
  return res(404,{error:{message:'unknown '+method+' '+url}})};
 D.doc=()=>JSON.parse(D.file.content);
 return D;
}
module.exports=fakeDrive;
