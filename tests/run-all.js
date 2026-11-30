// اجرا: node tests/run-all.js   (نیازمند Node.js ≥ 22 برای node:sqlite)
const {spawnSync}=require('child_process'),fs=require('fs'),path=require('path');
const files=fs.readdirSync(__dirname).filter(f=>/^stage.*\.js$/.test(f)).sort();let P=0,Fl=0,bad=[];
for(const f of files){const r=spawnSync(process.execPath,['--no-warnings',path.join(__dirname,f)],{encoding:'utf8',cwd:__dirname});
 const out=(r.stdout||'')+(r.stderr||''),p=(out.match(/^PASS /gm)||[]).length,fl=(out.match(/^FAIL /gm)||[]).length,okAll=/ALL OK/.test(out)&&r.status===0;
 console.log((okAll?'✔ ':'✘ ')+f.padEnd(26)+' PASS '+p+(fl?'  FAIL '+fl:''));P+=p;Fl+=fl;if(!okAll){bad.push(f);console.log(out.split('\n').filter(l=>/FAIL|Error/.test(l)).slice(0,5).join('\n'))}}
console.log('\nجمع: '+P+' قبول، '+Fl+' ردشده');process.exit(bad.length?1:0);
