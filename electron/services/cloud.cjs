const fs=require('node:fs');
const fsp=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const { Readable, Transform }=require('node:stream');
const { pipeline }=require('node:stream/promises');
const { spawn }=require('node:child_process');
const { compare,sha,manifest,verifyPublisher }=require('./release-security.cjs');
const {inspectSingleExe}=require('./single-exe.cjs');
const BUCKET='lotlens-releases';
function createCloud({app, safeStorage, dialog, getWindow, origin, config, blocked, emit}) {
  let token='', entitlement=null, expires=0, busy=false, selected=null, downloaded=null, workspace=false, authEpoch=0,authPending=null;
  const root=path.join(app.getPath('userData'),'lotlens-cloud');
  const sessionFile=path.join(root,'session.bin');
  async function releaseStagingRoot(source){
    const candidate=path.join(path.dirname(source),'.lotlens-cloud');
    try{await fsp.mkdir(candidate,{recursive:true});return candidate;}catch{return root;}
  }
  const secure=()=>safeStorage.isEncryptionAvailable() && !(process.platform==='linux' && safeStorage.getSelectedStorageBackend?.()==='basic_text');
  const request=async (url,options={})=>fetch(url,{redirect:'error',signal:AbortSignal.timeout(30000),...options});
  const headers=(extra={})=>({apikey:config.anonKey||'',Authorization:`Bearer ${token}`,...extra});
  async function json(url,options={}) { const r=await request(url,options); const data=await r.json().catch(()=>null); if(!r.ok) throw Error(`Cloud HTTP ${r.status}: ${typeof data?.error==='string'?data.error:typeof data?.message==='string'?data.message:'Request failed.'}`);return data; }
  async function authorize(t,force=false) {
    if(typeof t!=='string'||t.length>20000||!t) throw Error('Sign in first.');
    if(t===token&&entitlement&&expires>Date.now()&&!force)return entitlement;
    if(authPending?.token===t)return authPending.promise;
    if(!origin||!config.anonKey)throw Error('Cloud configuration missing.');
    const epoch=++authEpoch;
    const promise=(async()=>{try{
      const h={apikey:config.anonKey,Authorization:`Bearer ${t}`};
      const user=await json(`${origin}/auth/v1/user`,{headers:h});
      if(!user.id||user.is_anonymous)throw Error('Access denied.');
      const rows=await json(`${origin}/rest/v1/lotlens_user_access?select=role,is_active&auth_user_id=eq.${encodeURIComponent(user.id)}`,{headers:h});
      const access=rows[0]; if(!access?.is_active||!['HO','SUPER_ADMIN'].includes(access.role))throw Error('Your account is not authorized to access 6 FIELD LOT LENS.');
      const profiles=await json(`${origin}/rest/v1/users?select=name,employee_code,email,mobile,status&auth_user_id=eq.${encodeURIComponent(user.id)}`,{headers:h});
      const p=profiles[0]||{};if(p.status&&p.status.toUpperCase()!=='ACTIVE')throw Error('Employee account is inactive.');
      if(epoch!==authEpoch)throw Error('Authorization changed. Retry.');
      token=t;entitlement={id:user.id,email:user.email,lastSignIn:user.last_sign_in_at,role:access.role,profile:p};expires=Date.now()+60000;return entitlement;
    }catch(e){if(epoch===authEpoch){token='';entitlement=null;expires=0;}throw e;}finally{if(authPending?.epoch===epoch)authPending=null;}})();
    authPending={token:t,promise,epoch};return promise;
  }
  const requireAuth=()=>authorize(token);
  async function edge(name,body={}){await authorize(token,true);return json(`${origin}/functions/v1/${name}`,{method:'POST',headers:headers({'Content-Type':'application/json'}),body:JSON.stringify(body),signal:AbortSignal.timeout(name==='lotlens-admin'&&body.action==='publish'?145000:30000)});}
  async function exclusive(fn){if(busy)throw Error('Another software release operation is running.');busy=true;try{return await fn();}finally{busy=false;}}
  const progress=(x)=>emit(x);
  async function check(){if(busy)throw Error('Release operation running.');await fsp.mkdir(root,{recursive:true});let deviceId;const deviceFile=path.join(root,'device-id');try{deviceId=(await fsp.readFile(deviceFile,'utf8')).trim();}catch{deviceId=crypto.randomUUID();await fsp.writeFile(deviceFile,deviceId,{mode:0o600});}const data=await edge('lotlens-update-check',{deviceId,currentVersion:app.getVersion()});const r=data.release;if(!r||compare(r.version,app.getVersion())<=0)return {status:'current',currentVersion:app.getVersion()};const m=manifest(r.signedMetadata,config.releasePublicKey);const installer=m.files.find(x=>x.name.endsWith('.exe'));if(m.version!==r.version||installer.sha512!==r.sha512||installer.size!==r.sizeBytes)throw Error('Release metadata mismatch.');return {status:'available',currentVersion:app.getVersion(),version:r.version,message:r.releaseNotes||'',sizeBytes:r.sizeBytes};}
  async function update(){return exclusive(async()=>{
    if(workspace||blocked())throw Error('Return to the application selector after saving your work.');
    const owner=entitlement?.id;const r=(await edge('lotlens-update-check')).release;
    if(!r||compare(r.version,app.getVersion())<=0)throw Error('No newer release.');
    const m=manifest(r.signedMetadata,config.releasePublicKey), f=m.files.find(x=>x.name.endsWith('.exe'));
    if(m.version!==r.version||f.sha512!==r.sha512||f.size!==r.sizeBytes)throw Error('Release metadata mismatch.');
    if(downloaded){await fsp.rm(downloaded.dir,{recursive:true,force:true});downloaded=null;}
    await fsp.mkdir(root,{recursive:true});const dir=await fsp.mkdtemp(path.join(root,'update-'));const file=path.join(dir,f.name);
    try { const u=new URL(r.installerUrl);if(u.origin!==origin||!u.pathname.startsWith('/storage/v1/object/sign/'+BUCKET+'/'))throw Error('Untrusted download URL.');
      const res=await request(u,{signal:AbortSignal.timeout(30*60*1000)});if(!res.ok||!res.body)throw Error('Installer download failed.');
      let n=0;const start=Date.now();const count=new Transform({transform(chunk,_enc,cb){n+=chunk.length;if(n>f.size)return cb(Error('Installer size mismatch.'));progress({kind:'update',status:'downloading',currentVersion:app.getVersion(),version:r.version,percent:n/f.size*100,transferred:n,total:f.size,bytesPerSecond:n/Math.max(1,(Date.now()-start)/1000)});cb(null,chunk);}});
      await pipeline(Readable.fromWeb(res.body),count,fs.createWriteStream(file,{flags:'wx'}));if(n!==f.size||await sha(file)!==f.sha512)throw Error('Installer integrity check failed.');await verifyPublisher(file,config.publisherThumbprint);
      if(!token||entitlement?.id!==owner)throw Error('Session changed during download.');downloaded={dir,file,version:r.version,sha512:f.sha512,owner};return {status:'downloaded',currentVersion:app.getVersion(),version:r.version,message:'Verified installer ready. Click Restart & Install.'};
    }catch(e){await fsp.rm(dir,{recursive:true,force:true});throw e;}
  });}
  async function install(automatic=false){return exclusive(async()=>{if(workspace||blocked()||!downloaded)throw Error('No verified installer or processing is active.');const a=await authorize(token,true);if(downloaded.owner!==a.id)throw Error('Download again for this account.');if(automatic&&(!app.isPackaged||a.role!=='HO'))throw Error('Automatic installation is restricted to installed HO clients.');const r=(await edge('lotlens-update-check')).release;if(!r||r.version!==downloaded.version||r.sha512!==downloaded.sha512)throw Error('Release changed. Check for updates again.');if(await sha(downloaded.file)!==downloaded.sha512)throw Error('Installer changed.');await verifyPublisher(downloaded.file,config.publisherThumbprint);if(!automatic){const result=await dialog.showMessageBox(getWindow(),{type:'question',buttons:['Cancel','Restart & install'],defaultId:0,cancelId:0,message:`Install version ${downloaded.version}?`,detail:'The app will close. Windows may ask for permission.'});if(result.response!==1)return {status:'downloaded',version:downloaded.version,currentVersion:app.getVersion()};}if(workspace||blocked()||!downloaded||!token||entitlement?.id!==a.id)throw Error('Processing is active or session changed.');const p=spawn(downloaded.file,automatic?['/S','--updated','--force-run']:['--updated','--force-run'],{detached:true,stdio:'ignore',windowsHide:false});await new Promise((ok,fail)=>{p.once('spawn',ok);p.once('error',fail);});p.unref();setTimeout(()=>app.quit(),200);return {status:'installing',version:downloaded.version,currentVersion:app.getVersion()};});}
  async function inspectExe(filePath,metadataPath){return exclusive(async()=>{
    const a=await authorize(token,true);
    if(a.role!=='SUPER_ADMIN')throw Error('Administrator access required.');
    if(selected)await fsp.rm(selected.dir,{recursive:true,force:true});
    selected=null;
    if(!filePath){const exeDir=path.dirname(process.execPath);const releaseDir=path.basename(exeDir).toLowerCase()==='win-unpacked'?path.dirname(exeDir):exeDir;const d=await dialog.showOpenDialog(getWindow(),{title:'Select signed installer and release metadata',defaultPath:releaseDir,properties:['openFile','multiSelections'],filters:[{name:'Installer and release metadata',extensions:['exe','json']}]});if(d.canceled)return null;const exe=d.filePaths.find(p=>path.extname(p).toLowerCase()==='.exe');if(!exe)throw Error('Select the versioned installer .exe.');filePath=exe;metadataPath=d.filePaths.find(p=>path.basename(p).toLowerCase()===`${path.basename(filePath).toLowerCase()}.release.json`);}
     const stageRoot=await releaseStagingRoot(filePath);const dir=await fsp.mkdtemp(path.join(stageRoot,'release-'));
    try{
      const {m,envelope,files}=await inspectSingleExe(filePath,dir,config,undefined,metadataPath);
      const current=await authorize(token,true);
      if(current.id!==a.id||current.role!=='SUPER_ADMIN')throw Error('Session or permissions changed. Select the release again.');
      const trust=await edge('lotlens-admin',{action:'signing-config'});
      if(!trust?.configured||trust.publicKey!==config.releasePublicKey)throw Error('Cloud v4 signing key is not configured or does not match this application. Complete the one-time signing setup and restart.');
      const history=await edge('lotlens-admin',{action:'history'});
      if(!Array.isArray(history?.rows))throw Error('Cloud version check failed.');
      const latest=history.rows.reduce((v,r)=>!v||compare(r.version,v)>0?r.version:v,null);
      if(latest&&compare(m.version,latest)<=0)throw Error(`Version ${m.version} is not newer than cloud version ${latest}. Build a higher version.`);
      selected={dir,envelope,m,owner:a.id};
      return {archiveName:path.basename(filePath),files,version:m.version,latestVersion:latest,verified:true};
    }catch(e){await fsp.rm(dir,{recursive:true,force:true});throw e;}
  });}
  async function uploadTus(file,objectName,size,onProgress){const storageOrigin=new URL(origin);if(storageOrigin.hostname.endsWith('.supabase.co'))storageOrigin.hostname=storageOrigin.hostname.replace(/\.supabase\.co$/,'.storage.supabase.co');const endpoint=new URL('/storage/v1/upload/resumable',storageOrigin);const meta=Object.entries({bucketName:BUCKET,objectName,contentType:'application/octet-stream',cacheControl:'3600'}).map(([k,v])=>`${k} ${Buffer.from(v).toString('base64')}`).join(',');const h=()=>headers({'Tus-Resumable':'1.0.0'});const start=await request(endpoint,{method:'POST',headers:{...h(),'Upload-Length':String(size),'Upload-Metadata':meta}});if(start.status!==201){const e=await start.json().catch(()=>null);throw Error(`Upload could not start (HTTP ${start.status}): ${e?.message||e?.error||'Check storage permissions and file size limits.'}`);}const loc=new URL(start.headers.get('location'),endpoint);if(loc.origin!==endpoint.origin||!loc.pathname.startsWith('/storage/v1/upload/resumable/'))throw Error('Unexpected upload URL.');const fd=await fsp.open(file,'r');let offset=0;try{while(offset<size){const b=Buffer.alloc(Math.min(6*1024*1024,size-offset));const {bytesRead}=await fd.read(b,0,b.length,offset);if(bytesRead!==b.length)throw Error('Artifact changed during upload.');let ok=false;for(let i=0;i<3&&!ok;i++){try{const res=await request(loc,{method:'PATCH',headers:{...h(),'Upload-Offset':String(offset),'Content-Type':'application/offset+octet-stream'},body:b});if(res.status!==204||Number(res.headers.get('upload-offset'))!==offset+b.length)throw Error('Upload interrupted.');offset+=b.length;ok=true;}catch{const head=await request(loc,{method:'HEAD',headers:h()});const remote=Number(head.headers.get('upload-offset'));if(head.ok&&remote===offset+b.length){offset=remote;ok=true;}else if(!head.ok||remote!==offset)throw Error('Upload session interrupted. Retry release upload.');}}if(!ok)throw Error('Upload interrupted.');onProgress(offset);}}finally{await fd.close();}}
  async function publish(notes){return exclusive(async()=>{if(!selected)throw Error('Select and verify a signed release first.');const a=await authorize(token,true);if(a.role!=='SUPER_ADMIN')throw Error('Administrator access required.');if(selected.owner!==a.id)throw Error('Select a release for this account.');const {dir,m,envelope}=selected;const history=await edge('lotlens-admin',{action:'history'});if(!Array.isArray(history?.rows))throw Error('Could not verify cloud release history. Try again.');const latest=history.rows.reduce((v,r)=>!v||compare(r.version,v)>0?r.version:v,null);if(latest&&compare(m.version,latest)<=0)throw Error(`Release ${m.version} is not newer than cloud version ${latest}. Build a higher version before publishing.`);const answer=await dialog.showMessageBox(getWindow(),{type:'question',buttons:['Cancel','Publish update'],defaultId:0,cancelId:0,message:`Publish version ${m.version} to authorized employees?`,detail:'This is a live software release.'});if(answer.response!==1)return {cancelled:true};if(!selected||selected.owner!==a.id)throw Error('Session changed. Select release again.');const prefix=selected.uploadedPrefix||`staging/${a.id}/${crypto.randomUUID()}`;let sent=0;const total=m.files.reduce((n,f)=>n+f.size,0),started=Date.now();if(!selected.uploadedPrefix){for(const f of m.files){await uploadTus(path.join(dir,f.name),`${prefix}/${f.name}`,f.size,n=>progress({kind:'publish',percent:(sent+n)/total*100,transferred:sent+n,total,bytesPerSecond:(sent+n)/Math.max(1,(Date.now()-started)/1000)}));sent+=f.size;}if(!selected||selected.owner!==a.id)throw Error('Session changed.');selected.uploadedPrefix=prefix;}const result=await edge('lotlens-admin',{action:'publish',prefix,envelope,notes:String(notes||'').slice(0,10000)});if(typeof result?.release!=='string'||!result.release)throw Error('Publication not confirmed by cloud. Check Release history before retrying.');selected=null;await fsp.rm(dir,{recursive:true,force:true}).catch(()=>{});return result;});}
  return {authorize,requireAuth,check,update,install,inspectExe,publish,admin:async body=>{const a=await authorize(token,true);if(a.role!=='SUPER_ADMIN')throw Error('Administrator access required.');return edge('lotlens-admin',body);},setWorkspace:v=>{if(v&&busy)throw Error("Finish the update operation first.");workspace=!!v;},isBusy:()=>busy,clear:()=>{authEpoch++;authPending=null;token='';entitlement=null;expires=0;if(downloaded)fsp.rm(downloaded.dir,{recursive:true,force:true}).catch(()=>{});downloaded=null;if(selected)fsp.rm(selected.dir,{recursive:true,force:true}).catch(()=>{});selected=null;workspace=false;},sessionGet:async()=>{if(!secure())return null;try{return safeStorage.decryptString(await fsp.readFile(sessionFile));}catch{return null;}},sessionSet:async value=>{if(typeof value!=='string'||value.length>100000||!secure())throw Error('Secure session storage unavailable.');await fsp.mkdir(root,{recursive:true});await fsp.writeFile(sessionFile,safeStorage.encryptString(value),{mode:0o600});},sessionRemove:async()=>{await fsp.rm(sessionFile,{force:true});}};
}
module.exports={createCloud};
