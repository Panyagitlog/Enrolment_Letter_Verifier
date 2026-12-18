import { createHash } from 'node:crypto';
import { authorize, verifyEnvelope, Denied, cors, reply, errorReply } from '../_shared/lotlens.ts';
const BUCKET='lotlens-releases';
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});if(req.method!=='POST')return reply(405,{error:'Method not allowed.'});
  try{
    const {db,user}=await authorize(req,true);
    const body=await req.json();
    if(body.action==='signing-config'){const key=Deno.env.get('LOTLENS_RELEASE_PUBLIC_KEY_V4');return reply(200,{configured:!!key,publicKey:key||null});}
    if(body.action==='publish'){
      const m=await verifyEnvelope(body.envelope);
      const prefix=body.prefix;if(typeof prefix!=='string'||!prefix.startsWith(`staging/${user.id}/`)||!/^staging\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/.test(prefix))throw new Denied(400,'Invalid release path.');
      const {data:objects,error}=await db.storage.from(BUCKET).list(prefix,{limit:10});if(error||!objects||objects.length!==m.files.length)throw new Denied(400,'Release artifacts missing.');
      for(const f of m.files){const o=objects.find(o=>o.name===f.name);if(!o||Number(o.metadata?.size)!==f.size)throw new Denied(400,'Artifact size mismatch.');}
      // Stream every uploaded artifact through a native incremental SHA-512 hash.
      // No installer is executed, and no large artifact is held entirely in memory.
      for(const f of m.files){
        const {data:signed,error:se}=await db.storage.from(BUCKET).createSignedUrl(`${prefix}/${f.name}`,600);
        if(se||!signed?.signedUrl)throw new Denied(400,'Artifact unavailable.');
        const response=await fetch(signed.signedUrl,{redirect:'error',signal:AbortSignal.timeout(120000)});
        if(!response.ok||!response.body)throw new Denied(400,'Artifact unavailable.');
        const hash=createHash('sha512');let n=0;const reader=response.body.getReader();
        try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>f.size)throw new Denied(400,'Artifact size mismatch.');hash.update(value);}}
        finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
        if(n!==f.size||hash.digest('base64')!==f.sha512)throw new Denied(400,'Artifact integrity check failed.');
      }
      const installer=m.files.find(f=>f.name.endsWith('.exe'))!,block=m.files.find(f=>f.name.endsWith('.blockmap'));
      const {data,error:err}=await db.rpc('lotlens_publish_verified_release',{p_version:m.version,p_installer:`${prefix}/${installer.name}`,p_manifest:m.files.some(f=>f.name==='latest.yml')?`${prefix}/latest.yml`:null,p_blockmap:block?`${prefix}/${block.name}`:null,p_sha:installer.sha512,p_size:installer.size,p_notes:String(body.notes||'').slice(0,10000),p_metadata:body.envelope,p_actor:user.id});
      if(err)throw new Denied(409,'Release version already exists, is not newer, or administrator access changed.');return reply(200,{release:data});
    }
    if(body.action==='history'){const {data,error}=await db.from('lotlens_software_releases').select('id,version,status,size_bytes,release_notes,published_at,created_at').order('created_at',{ascending:false}).limit(100);if(error)throw error;return reply(200,{rows:data});}
    if(body.action==='users'){
      const q=String(body.query||'').trim().slice(0,100);let query=db.from('users').select('auth_user_id,name,employee_code,email,status').not('auth_user_id','is',null).order('name').limit(100);
      if(q){const clean=q.replace(/[^a-zA-Z0-9@. +'-]/g,'').replace(/'/g,'');if(clean)query=query.or(`name.ilike.%${clean}%,email.ilike.%${clean}%,employee_code.ilike.%${clean}%`);}
      const {data,error}=await query;if(error)throw error;const ids=(data||[]).map(x=>x.auth_user_id);const accesses=ids.length?await db.from('lotlens_user_access').select('auth_user_id,role,is_active,created_at').in('auth_user_id',ids):{data:[],error:null};if(accesses.error)throw accesses.error;return reply(200,{rows:(data||[]).map(p=>({...p,access:accesses.data?.find(a=>a.auth_user_id===p.auth_user_id)||null}))});
    }
    if(body.action==='set-ho'){
      if(typeof body.userId!=='string'||! /^[0-9a-f-]{36}$/i.test(body.userId)||typeof body.active!=='boolean')throw new Denied(400,'Invalid employee.');
      const {error}=await db.rpc('lotlens_set_ho_access',{p_actor:user.id,p_target:body.userId,p_active:body.active});if(error)throw new Denied(403,'Could not modify access. Superadmin assignments require a separate privileged operation.');return reply(200,{ok:true});
    }
    if(body.action==='devices'||body.action==='activity'){const table=body.action==='devices'?'lotlens_devices':'lotlens_activity';const {data,error}=await db.from(table).select('*').order(body.action==='devices'?'last_seen':'created_at',{ascending:false}).limit(200);if(error)throw error;return reply(200,{rows:data});}
    throw new Denied(400,'Unknown operation.');
  }catch(e){return errorReply(e);}
});
