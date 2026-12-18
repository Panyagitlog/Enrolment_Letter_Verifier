const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {inspectSingleExe}=require('../electron/services/single-exe.cjs');
const {manifest,sha}=require('../electron/services/release-security.cjs');
const pair=crypto.generateKeyPairSync('ed25519'),key=pair.publicKey.export({type:'spki',format:'der'}).toString('base64');
async function scenario(fn){
 const tmp=await fsp.mkdtemp(path.join(os.tmpdir(),'lotlens-single-'));const dir=path.join(tmp,'stage');await fsp.mkdir(dir);
 const name='Enrolment-Letter-Verifier-Setup-2.1.2.exe',source=path.join(tmp,name);
 await fsp.writeFile(source,'fictional bytes; not an executable');
 const m={appId:'com.dmcfs.desktop',platform:'win32',arch:'x64',version:'2.1.2',files:[{name,size:(await fsp.stat(source)).size,sha512:await sha(source)}]};
 const sign=obj=>{const payload=JSON.stringify(obj);return{payload,signature:crypto.sign(null,Buffer.from(payload),pair.privateKey).toString('base64')}};
 const sidecar=source+'.release.json';await fsp.writeFile(sidecar,JSON.stringify(sign(m)));
 const config={releasePublicKey:key,publisherThumbprint:'TEST'};
 let verified=0;const verify=async()=>{verified++};const inspect=()=>inspectSingleExe(source,dir,config,verify);
 try{await fn({source,dir,sidecar,m,sign,inspect,config,verify,count:()=>verified});}finally{await fsp.rm(tmp,{recursive:true,force:true});}
}
test('single EXE uses automatically found signature and verifies publisher',()=>scenario(async x=>{const r=await x.inspect();assert.equal(r.m.version,'2.1.2');assert.equal(r.files.length,1);assert.deepEqual(await fsp.readdir(x.dir),[path.basename(x.source)]);assert.equal(x.count(),1);}));
test('missing local signature rejects before staging',()=>scenario(async x=>{await fsp.rm(x.sidecar);await assert.rejects(x.inspect,/metadata is missing/);assert.equal(x.count(),0);}));
test('modified executable cannot be published',()=>scenario(async x=>{const b=await fsp.readFile(x.source);b[0]^=1;await fsp.writeFile(x.source,b);await assert.rejects(x.inspect,/integrity/);assert.equal(x.count(),0);}));
test('renamed EXE cannot change the signed version',()=>scenario(async x=>{x.m.version='2.1.3';await fsp.writeFile(x.sidecar,JSON.stringify(x.sign(x.m)));await assert.rejects(x.inspect,/metadata|version/);}));
test('wrong key rejects signed metadata',()=>scenario(async x=>{x.config.releasePublicKey=crypto.generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'der'}).toString('base64');await assert.rejects(x.inspect,/signature/);}));
test('publisher rejection prevents selection',()=>scenario(async x=>{await assert.rejects(()=>inspectSingleExe(x.source,x.dir,x.config,async()=>{throw Error('Publisher rejected');}),/Publisher rejected/);}));
test('signed installer-only manifest accepted; orphan blockmap rejected',()=>scenario(async x=>{assert.equal(manifest(x.sign(x.m),key).files.length,1);x.m.files.push({...x.m.files[0],name:x.m.files[0].name+'.blockmap'});assert.throws(()=>manifest(x.sign(x.m),key),/manifest/);}));
