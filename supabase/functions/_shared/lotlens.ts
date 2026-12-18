import { createClient } from 'npm:@supabase/supabase-js@2.57.0';
export const cors = { 'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Content-Type':'application/json' };
export const reply=(status:number,value:unknown)=>new Response(JSON.stringify(value),{status,headers:cors});
export class Denied extends Error { constructor(public status:number,message:string){super(message);} }
export async function authorize(req:Request,superOnly=false){
  const token=/^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization')||'')?.[1];
  if(!token)throw new Denied(401,'Authentication required.');
  const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');if(!url||!key)throw new Denied(503,'Cloud service not configured.');
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await db.auth.getUser(token);if(error||!data.user||data.user.is_anonymous)throw new Denied(401,'Authentication required.');
  const {data:a,error:e}=await db.from('lotlens_user_access').select('role,is_active').eq('auth_user_id',data.user.id).maybeSingle();if(e||!a?.is_active||!['HO','SUPER_ADMIN'].includes(a.role)||(superOnly&&a.role!=='SUPER_ADMIN'))throw new Denied(403,'Access denied.');
  const {data:p,error:pe}=await db.from('users').select('status').eq('auth_user_id',data.user.id).maybeSingle();if(pe||(p?.status&&p.status.toUpperCase()!=='ACTIVE'))throw new Denied(403,'Employee account inactive.');
  return {db,user:data.user,role:a.role};
}
export const parts=(v:string)=>{if(typeof v!=='string'||! /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(v))throw new Denied(400,'Invalid release version.');const p=v.split('.').map(Number);if(!p.every(Number.isSafeInteger))throw new Denied(400,'Invalid release version.');return p;};
export const compare=(a:string,b:string)=>{const x=parts(a),y=parts(b);for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0;};
const bytes=(v:string)=>Uint8Array.from(atob(v),c=>c.charCodeAt(0));
export type Artifact={name:string,size:number,sha512:string};
export async function verifyEnvelope(e:{payload:string,signature:string}){
  const key=Deno.env.get('LOTLENS_RELEASE_PUBLIC_KEY_V4');if(!key)throw new Denied(503,'Trusted release signing is not configured.');
  if(!e||typeof e.payload!=='string'||e.payload.length>20000||typeof e.signature!=='string'||e.signature.length>200)throw new Denied(400,'Invalid signed release.');
  const pub=await crypto.subtle.importKey('spki',bytes(key),{name:'Ed25519'},false,['verify']);
  if(!await crypto.subtle.verify('Ed25519',pub,bytes(e.signature),new TextEncoder().encode(e.payload)))throw new Denied(400,'Release signature invalid.');
  const m=JSON.parse(e.payload) as {version:string,appId:string,platform:string,arch:string,files:Artifact[]};parts(m.version);
  if(m.appId!=='com.dmcfs.desktop'||m.platform!=='win32'||m.arch!=='x64'||!Array.isArray(m.files)||m.files.length<1||m.files.length>3)throw new Denied(400,'Incompatible release.');
  const installer=`Enrolment-Letter-Verifier-Setup-${m.version}.exe`,names=new Set<string>();
  for(const f of m.files){if(![installer,'latest.yml',installer+'.blockmap'].includes(f.name)||names.has(f.name)||!Number.isSafeInteger(f.size)||f.size<=0||f.size>2*1024**3||! /^(?:[A-Za-z0-9+/]{86})==$/.test(f.sha512))throw new Denied(400,'Invalid artifact metadata.');names.add(f.name);}
  if(!names.has(installer)||(names.size>1&&!names.has('latest.yml')))throw new Denied(400,'Missing release artifacts.');return m;
}
export function errorReply(e:unknown){return e instanceof Denied?reply(e.status,{error:e.message}):reply(503,{error:'Cloud operation failed. Please retry or contact your administrator.'});}
