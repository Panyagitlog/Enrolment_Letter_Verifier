const test=require('node:test'),assert=require('node:assert/strict'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const security=require('../electron/services/release-security.cjs');
// Only the mock test process replaces Authenticode verification; production code is unchanged.
security.verifyPublisher=async()=>{};
const {createCloud}=require('../electron/services/cloud.cjs');
const pair=crypto.generateKeyPairSync('ed25519'),key=pair.publicKey.export({type:'spki',format:'der'}).toString('base64');
test('superadmin selects one EXE, uploads exactly one object and receives cloud release ID',async()=>{
 const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'lotlens-publish-'));
 const old=global.fetch,user='12345678-1234-1234-1234-123456789abc',origin='https://example.supabase.co',name='Enrolment-Letter-Verifier-Setup-2.1.2.exe',source=path.join(dir,name);
 const bytes=Buffer.from('fictional installer data');await fsp.writeFile(source,bytes);
 const payload=JSON.stringify({appId:'com.dmcfs.desktop',platform:'win32',arch:'x64',version:'2.1.2',files:[{name,size:bytes.length,sha512:crypto.createHash('sha512').update(bytes).digest('base64')}]});
 const envelope={payload,signature:crypto.sign(null,Buffer.from(payload),pair.privateKey).toString('base64')};
 await fsp.writeFile(source+'.release.json',JSON.stringify(envelope));
 let uploadCount=0,published=0,offset=0;const release='a1234567-1234-1234-1234-123456789abc';
 global.fetch=async(u,o)=>{
  const p=new URL(u).pathname;const send=(x,status=200)=>new Response(JSON.stringify(x),{status});
  if(p==='/auth/v1/user')return send({id:user,email:'admin@example.com'});
  if(p==='/rest/v1/lotlens_user_access')return send([{role:'SUPER_ADMIN',is_active:true}]);
  if(p==='/rest/v1/users')return send([{status:'ACTIVE'}]);
  if(p==='/functions/v1/lotlens-admin'){
   const b=JSON.parse(o.body);
   if(b.action==='signing-config')return send({configured:true,publicKey:key});
   if(b.action==='history')return send({rows:[{version:'2.1.1'}]});
   if(b.action==='publish'){assert.equal(JSON.parse(b.envelope.payload).files.length,1);assert.equal(uploadCount,1);assert.equal(offset,bytes.length);published++;return send({release});}
  }
  if(p==='/storage/v1/upload/resumable'&&o.method==='POST'){
   uploadCount++;
   const meta=Object.fromEntries(o.headers['Upload-Metadata'].split(',').map(x=>{const [k,v]=x.split(' ');return[k,Buffer.from(v,'base64').toString()]}));
   assert.equal(meta.bucketName,'lotlens-releases');assert.ok(meta.objectName.endsWith('/'+name));
   return new Response(null,{status:201,headers:{location:'/storage/v1/upload/resumable/mock-session'}});
  }
  if(p==='/storage/v1/upload/resumable/mock-session'&&o.method==='PATCH'){offset+=o.body.length;return new Response(null,{status:204,headers:{'upload-offset':String(offset)}});}
  throw Error('Unexpected mock request: '+p);
 };
 const c=createCloud({app:{getPath:()=>dir,getVersion:()=> '2.1.1'},safeStorage:{isEncryptionAvailable:()=>false},dialog:{showMessageBox:async()=>({response:1})},getWindow:()=>null,origin,config:{anonKey:'test',releasePublicKey:key,publisherThumbprint:'TEST'},blocked:()=>false,emit:()=>{}});
 try{await c.authorize('fake');const r=await c.inspectExe(source);assert.equal(r.verified,true);assert.equal(r.latestVersion,'2.1.1');assert.deepEqual(await c.publish('Test'),{release});assert.equal(published,1);assert.equal(uploadCount,1);await assert.rejects(()=>c.publish('again'),/Select and verify/);}finally{global.fetch=old;await fsp.rm(dir,{recursive:true,force:true});}
});
