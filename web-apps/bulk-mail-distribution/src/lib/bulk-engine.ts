export interface Student { enrollmentNo: string; name: string; email: string; whatsappMobile: string }
export interface DocumentRecord { enrollmentNo: string; fileName: string; storagePath: string; sha256?: string; error?: string }
export type MatchStatus = 'matched' | 'missing_pdf' | 'invalid_email' | 'duplicate' | 'suspected_dummy' | 'ambiguous_pdf';
export interface MatchResult extends Student { document: string; sha256?: string; status: MatchStatus; error?: string }
export const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
export function emailIssue(email: string): {status: 'invalid_email' | 'suspected_dummy'; error: string} | undefined {
  const address = email.trim().toLowerCase();
  const [local, domain] = address.split('@');
  if (!address || address.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(address) || local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..') || domain.split('.').some(p => p.length > 63)) return {status:'invalid_email',error:'Missing or malformed email address'};
  if (/(^|\.)(example\.(com|net|org)|invalid|localhost|test)$/.test(domain)) return {status:'invalid_email',error:'Reserved or placeholder domain'};
  if (/^(dummy|test|testing|sample|fake|noemail|notavailable|none|unknown|abc|xyz|asdf|qwerty|na)([._-]?\d+)?$/.test(local) || /^(mailinator\.com|tempmail\.com|guerrillamail\.com|gmial\.com|gmai\.com|gmal\.com|gmail\.con|yaho\.com|outlok\.com)$/.test(domain)) return {status:'suspected_dummy',error:'Possible placeholder, disposable address or domain typo; verify manually'};
}
export function canonicalEmail(email:string):string {
  const address=email.trim().toLowerCase(); const [local,domain]=address.split('@');
  if(domain==='gmail.com'||domain==='googlemail.com') return local.split('+')[0].replace(/\./g,'')+'@gmail.com';
  return address;
}
export async function sha256Hex(bytes:ArrayBuffer):Promise<string>{return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');}
export function validIdentifier(id:string, mode:string="enrollment"):boolean { return mode==="enrollment" ? /^DMCFSJU\d+$/.test(id) : /^[A-Z0-9][A-Z0-9-]{0,63}$/.test(id); }
export function matchStudents(students: Student[], documents: DocumentRecord[], mode="enrollment"): MatchResult[] {
  const counts = new Map<string,number>(); const emails = new Map<string,number>(); const docs = new Map<string,DocumentRecord[]>(); const filenames=new Map<string,number>(); const hashes=new Map<string,number>();
  for (const s of students) { const id=s.enrollmentNo.trim().toUpperCase(); const email=canonicalEmail(s.email); counts.set(id,(counts.get(id)||0)+1); if(email) emails.set(email,(emails.get(email)||0)+1); }
  for (const d of documents) { if(d.sha256) hashes.set(d.sha256,(hashes.get(d.sha256)||0)+1); filenames.set(d.fileName,(filenames.get(d.fileName)||0)+1); const id=d.enrollmentNo.trim().toUpperCase(); const list=docs.get(id)||[]; list.push(d); docs.set(id,list); }
  return students.map(raw => {
    const s={...raw,enrollmentNo:raw.enrollmentNo.trim().toUpperCase(),email:raw.email.trim()};
    const list=docs.get(s.enrollmentNo)||[]; const document=list.length===1?list[0].fileName:''; const issues: string[]=[];
    const issue=emailIssue(s.email); if(issue) issues.push(issue.error);
    const duplicate=(counts.get(s.enrollmentNo)||0)>1 || (emails.get(canonicalEmail(s.email))||0)>1;
    if((counts.get(s.enrollmentNo)||0)>1) issues.push('Duplicate enrollment number');
    if((emails.get(canonicalEmail(s.email))||0)>1) issues.push('Duplicate email address (all matching rows held)');
    if(!validIdentifier(s.enrollmentNo,mode)) issues.push('Invalid enrollment number');
    if(!s.name.trim()||s.name.length>255) issues.push('Missing or invalid student name');
    if(document&&(filenames.get(document)||0)>1) issues.push('Duplicate PDF filename');
    if(!list.length) issues.push('No matching PDF');
    if(list.length>1) issues.push('Multiple matching PDFs');
    if(list[0]?.error) issues.push(list[0].error);
    const hash=list[0]?.sha256; const identityBad=!!list.length&&(!hash||! /^[a-f0-9]{64}$/.test(hash)); const repeatedHash=!!hash&&(hashes.get(hash)||0)>1;
    if(identityBad) issues.push('Attachment fingerprint not available'); if(repeatedHash) issues.push('Identical PDF content uploaded more than once');
    const status: MatchStatus = duplicate?'duplicate':issue?issue.status:!list.length?'missing_pdf':list.length>1||list[0]?.error||identityBad||repeatedHash||!validIdentifier(s.enrollmentNo,mode)||!s.name.trim()||s.name.length>255||(filenames.get(document)||0)>1?'ambiguous_pdf':'matched';
    return {...s,document,sha256:hash,status,error:issues.join('; ')||undefined};
  });
}
export async function mapLimit<T,R>(items: T[], limit: number, fn:(item:T,index:number)=>Promise<R>): Promise<R[]> {
  const output: R[] = new Array(items.length); let next=0;
  await Promise.all(Array.from({length: Math.min(limit,items.length)},async()=>{while(next<items.length){const i=next++; output[i]=await fn(items[i],i);}}));
  return output;
}

// Only exact enrollment-number tokens at the start of the filename are accepted.
export function indexPdfFilename(fileName:string,size:number,mode="enrollment"):DocumentRecord {
 if(mode!=="enrollment"){
   const stem=fileName.replace(/\.pdf$/i,''); const id=stem.split("_")[0].trim().toUpperCase();
   const error=!/\.pdf$/i.test(fileName)||!validIdentifier(id,mode)?"Use exact identifier.pdf or identifier_Description.pdf (letters, digits and hyphens in identifier only)":size<5||size>10*1024*1024?"PDF size outside allowed range (5 bytes–10 MiB)":undefined;
   return {enrollmentNo:id,fileName,storagePath:fileName,error};
 }
 const base=fileName.replace(/\.pdf$/i,'');
 const id=base.match(/^(DMCFSJU\d+)(?=$|[_.\s-])/i)?.[1].toUpperCase()||'';
 const tokens=base.match(/DMCFSJU\d+/gi)||[];
 let error:string|undefined;
 if(!/\.pdf$/i.test(fileName)||!id||tokens.length!==1)error='Filename must begin with exactly one enrollment number, followed by a separator or .pdf';
 else if(size<5||size>10*1024*1024)error='PDF size outside allowed range (5 bytes–10 MiB)';
 return {enrollmentNo:id,fileName,storagePath:fileName,error};
}
