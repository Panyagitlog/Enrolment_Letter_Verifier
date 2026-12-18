import React, { useCallback, useEffect, useRef, useState } from 'react';
import { matchStudents, mapLimit, sleep, indexPdfFilename, sha256Hex } from './lib/bulk-engine';
import type { Student, DocumentRecord, MatchResult } from './lib/bulk-engine';
import * as XLSX from 'xlsx';
import { AlertCircle, CheckCheck, CheckCircle, Clock, Download, FileText, Send, Upload, XCircle, GraduationCap, Wallet, LogOut, ShieldCheck, LayoutDashboard, Files, ClipboardCheck, BarChart3, ChevronLeft, ChevronRight, ArrowLeftRight } from 'lucide-react';
import { getSupabaseConfigError, supabase } from './lib/supabase';

import {apps, getSendRequest, selectApp, type MailApp} from './lib/apps';

interface EmailResult { enrollmentNo: string; name: string; email: string; status: 'sent' | 'failed' | 'unknown' | 'not_attempted'; providerMessageId?: string; error?: string; timestamp: string }
interface Job { id: string; name: string; createdAt: string; totalRecords: number; sent: number; failed: number }

export default function DMCFSBulkApp() {
  const [active,setActive]=useState<MailApp>(apps[0]);
  const [busy,setBusy]=useState(false);
  const busyRef=useRef(false);
  const touchStart=useRef<{x:number;y:number}|null>(null);
  const updateBusy=useCallback((value:boolean)=>{busyRef.current=value;setBusy(value);},[]);
  const switchApp=useCallback((app:MailApp)=>{if(!busyRef.current){setActive(app);window.scrollTo({top:0,behavior:'auto'});}},[]);
  const shiftApp=useCallback((step:number)=>{if(!busyRef.current){setActive(current=>selectApp(current,step,false));window.scrollTo({top:0,behavior:'auto'});}},[]);
  const [userId,setUserId]=useState('');
  const [loginEmail,setLoginEmail]=useState(''); const [password,setPassword]=useState(''); const [loginError,setLoginError]=useState('');
  useEffect(()=>{
    let active = true;
    supabase.auth.getSession().then(({data})=>{ if(active) setUserId(data.session?.user.id||''); });
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>setUserId(session?.user.id||''));
    const receiveSession = (event: MessageEvent) => {
      if (event.source !== window.parent || event.data?.source !== 'lotlens-shell' || event.data?.type !== 'bulk-mail-session') return;
      const session = event.data.session;
      if (session?.access_token && session?.refresh_token) void supabase.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
    };
    window.addEventListener('message', receiveSession);
    return ()=>{ active=false; subscription.unsubscribe(); window.removeEventListener('message', receiveSession); };
  },[]);
  if(!userId)return <div className="portal-login"><main className="login-card"><img className="brand-logo" src="../brand/icon-mint.png" alt="DMCFS"/><div className="eyebrow">DMCFS · STAFF WORKSPACE</div><h1>Document distribution</h1><p>Sign in to access all three mail applications.</p><form className="space-y-3" onSubmit={async e=>{e.preventDefault();setLoginError('');const {error}=await supabase.auth.signInWithPassword({email:loginEmail,password});if(error)setLoginError(error.message);}}><input className="input-base w-full" type="email" required placeholder="Staff email" value={loginEmail} onChange={e=>setLoginEmail(e.target.value)}/><input className="input-base w-full" type="password" required placeholder="Password" value={password} onChange={e=>setPassword(e.target.value)}/><button className="btn-primary w-full">Sign in</button>{loginError&&<p className="text-red-600" role="alert">{loginError}</p>}</form></main></div>;
  return <div className="portal"><header className="portal-top"><img className="brand-logo" src="../brand/icon-mint.png" alt="DMCFS"/><div className="portal-brand"><strong>DMCFS</strong><span>MAIL DISTRIBUTION</span></div><div className="portal-top-right"><span className="secure-label"><ShieldCheck size={16}/> Staff workspace</span><button disabled={busy} className="btn-secondary flex items-center gap-2" onClick={()=>{if(window.confirm('Sign out? Download any current reports first.'))supabase.auth.signOut();}}><LogOut size={16}/> Sign out</button></div></header><div className="portal-layout"><aside className="portal-sidebar"><div className="eyebrow">APPLICATIONS</div>{apps.map((app,i)=>{const Icon=[FileText,GraduationCap,Wallet][i];return <button key={app.id} className={`app-switch ${active.id===app.id?'selected':''}`} aria-pressed={active.id===app.id} disabled={busy} onClick={()=>switchApp(app)}><Icon size={20}/><span>{app.short}<small>{['Enrollment letters','University documents','Monthly payments'][i]}</small></span></button>})}<div className="sidebar-note"><ShieldCheck size={18}/><div><strong>Private documents</strong><p>Each workspace uses its own template, attachment bucket and endpoint.</p></div></div>{busy&&<p className="text-xs text-slate-600">The page stays open while direct email batches are submitted.</p>}</aside><div className="portal-content"><div className="switcher-bar" onTouchStart={e=>{touchStart.current={x:e.touches[0].clientX,y:e.touches[0].clientY};}} onTouchCancel={()=>{touchStart.current=null;}} onTouchEnd={e=>{const start=touchStart.current;touchStart.current=null;if(!start||busyRef.current)return;const t=e.changedTouches[0];const dx=t.clientX-start.x,dy=t.clientY-start.y;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5)shiftApp(dx<0?1:-1);}}><div className="switcher-context"><ArrowLeftRight size={16}/><div><strong>Application workspace</strong><span>{busy?'Direct sending · switching locked':'Choose a workspace or swipe this bar'}</span></div></div><div className="switcher-controls"><button type="button" aria-label="Previous application" disabled={busy||active.id===apps[0].id} onClick={()=>shiftApp(-1)}><ChevronLeft size={20}/></button><span className="switcher-current" aria-live="polite">{active.short}<small>{apps.findIndex(a=>a.id===active.id)+1} / {apps.length}</small></span><button type="button" aria-label="Next application" disabled={busy||active.id===apps[apps.length-1].id} onClick={()=>shiftApp(1)}><ChevronRight size={20}/></button></div></div>{apps.map(app=><div key={`${userId}-${app.id}`} hidden={active.id!==app.id}><Workspace app={app} onBusy={updateBusy}/></div>)}</div></div></div>;
}

function Workspace({app,onBusy}:{app:MailApp;onBusy:(busy:boolean)=>void}) {
  const defaultStudentText = `${app.identifier},Student Name,Email ID,WhatsApp Mobile`;
  const [campaignId,setCampaignId]=useState(''); const [stage,setStage]=useState(''); const [runError,setRunError]=useState('');
  const running=useRef(false);

  const [studentText, setStudentText] = useState(defaultStudentText);
  const [studentFile, setStudentFile] = useState<File | null>(null);
  const [documentFiles, setDocumentFiles] = useState<File[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [matchResults, setMatchResults] = useState<MatchResult[]>([]);
  const [emailResults, setEmailResults] = useState<EmailResult[]>([]);
  const jobs: Job[] = campaignId ? [{
    id:campaignId,
    name:'Direct send',
    createdAt:emailResults[0]?.timestamp||new Date().toISOString(),
    totalRecords:matchResults.filter(r=>r.status==='matched').length,
    sent:emailResults.filter(r=>r.status==='sent').length,
    failed:emailResults.filter(r=>r.status==='failed'||r.status==='unknown').length,
  }] : [];
  const [isStarting, setIsStarting] = useState(false);
  const [progress, setProgress] = useState(0);

  const parseCsv = useCallback((text: string): Student[] => {
    const rows = text.trim().split(/\r?\n/).map(line => {
      const cells: string[] = []; let cell = ''; let quoted = false;
      for (let index = 0; index < line.length; index++) {
        const character = line[index];
        if (character === '"') { if (quoted && line[index + 1] === '"') { cell += '"'; index++; } else quoted = !quoted; }
        else if (character === ',' && !quoted) { cells.push(cell.trim()); cell = ''; } else cell += character;
      }
      cells.push(cell.trim()); return cells;
    });
    if (rows.length < 2) return [];
    const headers = rows[0].map(header => header.replace(/^\uFEFF/, '').toLowerCase());
    const enrollmentIndex = headers.findIndex(header => app.id==='enrollment' ? (header.includes('enrollment') || header.includes('enrolment')) : app.id==='jain_certificate' ? /register|registration/.test(header) : /maxus/.test(header));
    const nameIndex = headers.findIndex(header => header.includes('name'));
    const emailIndex = headers.findIndex(header => header.includes('email'));
    const whatsappIndex = headers.findIndex(header => header.includes('whatsapp'));
    const mobileIndex = whatsappIndex >= 0 ? whatsappIndex : headers.findIndex(header => header.includes('mobile') || header.includes('phone'));
    if (enrollmentIndex < 0 || nameIndex < 0 || emailIndex < 0) return [];
    return rows.slice(1).filter(row => row.some(Boolean)).map(row => ({ enrollmentNo: row[enrollmentIndex] || '', name: row[nameIndex] || '', email: row[emailIndex] || '', whatsappMobile: mobileIndex >= 0 ? row[mobileIndex] || '' : '' }));
  }, [app.id]);

  const parseStudentFile = useCallback(async (file: File) => {
    const extension = file.name.toLowerCase().split('.').pop();
    if (extension === 'xlsx' || extension === 'xls' || extension === 'xlsb' || extension === 'ods') {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      return parseCsv(XLSX.utils.sheet_to_csv(workbook.Sheets[workbook.SheetNames[0]]));
    }
    return parseCsv(await file.text());
  }, [parseCsv]);

  const parseDocuments = useCallback(async (files: File[]) => {
    let done=0;
    return mapLimit(files, 3, async file => {
      const indexed=indexPdfFilename(file.name,file.size,app.id);
      let sha256: string|undefined; let error=indexed.error;
      // Byte fingerprint only: no OCR, PDF parser, name or text extraction.
      try { if(!error) sha256=await sha256Hex(await file.arrayBuffer()); }
      catch { error='Unable to fingerprint the attachment'; }
      done++; if(done%20===0||done===files.length){setProgress(Math.round(done/files.length*20));await sleep(0);}
      return {...indexed,sha256,error};
    });
  }, [app.id]);

  const sendMatches = useCallback(async (results: MatchResult[], files: File[]) => {
    const matched=results.filter(r=>r.status==='matched');
    const configError=getSupabaseConfigError(); if(configError) throw new Error(configError);
    const {data:{session}}=await supabase.auth.getSession(); if(!session) throw new Error('Sign in before sending');
    const operatorQuery=supabase.from(app.operatorApp?'distribution_mail_operators':'enrollment_mail_operators').select('user_id').eq('user_id',session.user.id);
    const {data:operator,error:operatorError}=await (app.operatorApp?operatorQuery.eq('app',app.operatorApp):operatorQuery).maybeSingle();
    if(operatorError||!operator) throw new Error('Your staff account is not authorized for this application.');
    if(!matched.length){setProgress(100);setStage('Validation complete; no recipients were eligible for sending.');return;}
    const campaign=crypto.randomUUID(); setCampaignId(campaign);
    const filesByName=new Map(files.map(f=>[f.name,f]));
    const prepared: Array<{record:{enrollment_no:string;student_name:string;email:string;document_path:string;attachment_sha256:string}}>=[];
    for(let offset=0;offset<matched.length;offset+=100){
      const batch=matched.slice(offset,offset+100);
      setStage(`Uploading verified documents · ${offset}/${matched.length}. No email is submitted until all matched PDFs are uploaded.`);
      const rows=await mapLimit(batch,4,async r=>{
        const file=filesByName.get(r.document);
        if(!file||!r.sha256||indexPdfFilename(file.name,file.size,app.id).enrollmentNo!==r.enrollmentNo) throw new Error('A matched PDF or fingerprint is unavailable; no email was submitted.');
        const signature=await file.slice(0,5).text();
        if(signature!=='%PDF-') throw new Error(`${file.name} has an invalid PDF signature; no email was submitted.`);
        const path=`${session.user.id}/${campaign}/${r.enrollmentNo}.pdf`;
        let failure='Upload failed';
        for(let attempt=0;attempt<3;attempt++){
          try {
            const {error}=await supabase.storage.from(app.bucket).upload(path,file,{upsert:false,contentType:'application/pdf'});
            if(!error) return {record:{enrollment_no:r.enrollmentNo,student_name:r.name,email:r.email,document_path:path,attachment_sha256:r.sha256}};
            failure=error.message;
            if(String((error as {statusCode?:string}).statusCode)==='409'||/already exists|duplicate/i.test(failure)){
              const {data:existing,error:readError}=await supabase.storage.from(app.bucket).download(path);
              if(!readError&&existing&&await sha256Hex(await existing.arrayBuffer())===r.sha256) return {record:{enrollment_no:r.enrollmentNo,student_name:r.name,email:r.email,document_path:path,attachment_sha256:r.sha256}};
              throw new Error('An existing upload could not be verified.');
            }
          } catch(e){failure=e instanceof Error?e.message:String(e);}
          if(attempt<2) await sleep(500*2**attempt);
        }
        throw new Error(`Upload failed for ${r.enrollmentNo}: ${failure}. No email was submitted; any successfully uploaded PDFs remain private in storage.`);
      });
      prepared.push(...rows);
      setProgress(20+Math.round((offset+batch.length)/matched.length*10));
      await sleep(0);
    }
    const accumulated:EmailResult[]=[];
    const unknownResults=(items:typeof prepared,reason:string,status:EmailResult['status']):EmailResult[]=>items.map(({record})=>({enrollmentNo:record.enrollment_no,name:record.student_name,email:record.email,status,error:reason,timestamp:new Date().toISOString()}));
    for(let offset=0;offset<prepared.length;offset+=8){
      const batch=prepared.slice(offset,offset+8);
      setStage(`Sending directly through ${app.endpoint} · ${offset}/${prepared.length}. Keep this page open.`);
      const request=getSendRequest(app.id,campaign,batch.map(item=>item.record));
      const {data,error}=await supabase.functions.invoke(request.endpoint,{body:request.body});
      const response=data as {results?:unknown;error?:string;halt?:boolean}|null;
      if(error||!Array.isArray(response?.results)){
        const reason=`The endpoint response was not confirmed${error?.message?`: ${error.message}`:response?.error?`: ${response.error}`:''}. Reconcile the send journal before retrying.`;
        accumulated.push(...unknownResults(batch,reason,'unknown'));
        const remaining=prepared.slice(offset+batch.length);
        accumulated.push(...unknownResults(remaining,'Not submitted because the previous batch outcome is uncertain.','not_attempted'));
        setEmailResults([...accumulated]);
        throw new Error(reason);
      }
      const returned=response.results as Array<{enrollment_no?:unknown;status?:unknown;provider_message_id?:unknown;error?:unknown}>;
      for(const {record} of batch){
        const outcome=returned.find(item=>item?.enrollment_no===record.enrollment_no);
        const status:EmailResult['status']=outcome?.status==='sent'?'sent':outcome?.status==='failed'?'failed':'unknown';
        accumulated.push({enrollmentNo:record.enrollment_no,name:record.student_name,email:record.email,status,
          providerMessageId:typeof outcome?.provider_message_id==='string'?outcome.provider_message_id:undefined,
          error:typeof outcome?.error==='string'?outcome.error:status==='unknown'?'No definitive result returned; reconcile before retrying.':undefined,
          timestamp:new Date().toISOString()});
      }
      if(response.halt){
        accumulated.push(...unknownResults(prepared.slice(offset+batch.length),'Not submitted because the server halted the sending batch.','not_attempted'));
        setEmailResults([...accumulated]);
        throw new Error('The mail server halted this batch because of a provider configuration or quota issue. Review the report and reconcile any unknown results before retrying.');
      }
      setEmailResults([...accumulated]);
      setProgress(30+Math.round((offset+batch.length)/prepared.length*70));
      await sleep(0);
    }
    setProgress(100);
  }, [app]);

  const startProcessing = useCallback(async () => {
    if (running.current || isStarting || documentFiles.length === 0 || (!studentFile && !studentText.trim())) return;
    if(!window.confirm(`Confirm this is a ${app.title} campaign. All selected PDFs must be verified ${app.attachment} documents and the master file must contain the matching ${app.identifier}.`))return;
    if(!window.confirm('This creates a new direct-send batch and can resend documents sent previously. Check the send journal and Resend history first. Continue only if you intend to start a new batch.'))return;
    running.current=true; onBusy(true); setIsStarting(true); setCampaignId(''); setEmailResults([]); setMatchResults([]); setProgress(0); setRunError(''); setStage('Indexing filenames and checking duplicate files');
    try {
      const nextStudents = studentFile ? await parseStudentFile(studentFile) : parseCsv(studentText);
      if(!nextStudents.length) throw new Error('No student records found. Check the selected application and Excel headers.');
      const nextDocuments = await parseDocuments(documentFiles); const nextMatches = matchStudents(nextStudents, nextDocuments,app.id);
      setStudents(nextStudents); setDocuments(nextDocuments); setMatchResults(nextMatches);
      await sendMatches(nextMatches, documentFiles);
    } catch(e) {setRunError(e instanceof Error?e.message:String(e));} finally { running.current=false; onBusy(false); setIsStarting(false); setStage(''); }
  }, [documentFiles, isStarting, parseDocuments, parseCsv, parseStudentFile, sendMatches, studentFile, studentText, app, onBusy]);

  useEffect(()=>{if(!isStarting)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[isStarting]);
  return <div className="workspace">
    <div className="workspace-heading"><div><div className="eyebrow">DOCUMENT DISTRIBUTION / {app.short.toUpperCase()}</div><h1>{app.title}</h1><p>{app.description}</p></div><button onClick={startProcessing} disabled={isStarting || documentFiles.length === 0 || (!studentFile && !studentText.trim())} className="btn-primary flex items-center gap-2"><Send size={18}/>{isStarting ? `Processing ${progress}%` : 'Start Bulk Sending'}</button></div>
    <div className="workspace-meta"><span><ShieldCheck size={15}/> Exact {app.identifier.toLowerCase()} match</span><span>4,000-record workflow</span><span>Private PDF storage</span><span className="endpoint-label">Function: <code>{app.endpoint}</code></span></div>
    <nav className="workspace-nav">{[['dashboard','Dashboard',LayoutDashboard],['import','Import',Files],['match','Match & Validate',ClipboardCheck],['send','Send',Send],['reports','Reports',BarChart3]].map(([id,label,Icon])=>{const NavIcon=Icon as typeof Send;return <a key={id as string} href={`#${app.id}-${id}`}><NavIcon size={16}/>{label as string}</a>})}</nav>
    <main className="workspace-main">{stage&&<p role="status" className="bg-blue-50 p-3 rounded">{stage} · {progress}% — keep this tab open.</p>}{runError&&<p role="alert" className="bg-red-50 p-3 rounded">{runError}</p>}
      <section id={`${app.id}-dashboard`} className="scroll-mt-24"><DashboardView jobs={jobs} /></section>
      <section id={`${app.id}-import`} className="scroll-mt-24"><fieldset disabled={isStarting}><ImportView app={app} studentFile={studentFile} studentText={studentText} documentFiles={documentFiles} students={students} documents={documents} onStudentFileChange={setStudentFile} onStudentTextChange={setStudentText} onDocumentFilesChange={setDocumentFiles} /></fieldset></section>
      <section className="template-summary"><div><div className="eyebrow">EMAIL TEMPLATE</div><h2>{app.attachment}</h2><p>Personalized student name and {app.identifier.toLowerCase()}. Sent by {app.team}.</p></div><div className="template-tag"><FileText size={17}/> PDF attachment</div></section>
      <section id={`${app.id}-match`} className="scroll-mt-24"><MatchView app={app} results={matchResults} studentCount={students.length} documentCount={documents.length} /></section>
      <section id={`${app.id}-send`} className="scroll-mt-24"><DirectSendMonitor batchId={campaignId} results={emailResults} busy={isStarting} /></section>
      <section id={`${app.id}-reports`} className="scroll-mt-24"><ReportsView app={app} jobs={jobs} emailResults={emailResults} matches={matchResults} busy={isStarting} campaignId={campaignId} /></section>
    </main>
  </div>;
}

function ImportView({ app, studentFile, studentText, documentFiles, students, documents, onStudentFileChange, onStudentTextChange, onDocumentFilesChange }: { app:MailApp; studentFile: File | null; studentText: string; documentFiles: File[]; students: Student[]; documents: DocumentRecord[]; onStudentFileChange: (file: File | null) => void; onStudentTextChange: (text: string) => void; onDocumentFilesChange: (files: File[]) => void }) {
  const handleDocuments = (files: FileList | null) => { if (files) onDocumentFilesChange(Array.from(files).filter(file => file.name.toLowerCase().endsWith('.pdf'))); };
  return <div className="grid grid-cols-1 lg:grid-cols-2 gap-8"><div className="bg-white rounded-lg border border-slate-200 p-6"><div className="flex items-start gap-3 mb-4"><Upload className="w-5 h-5 text-blue-600" /><div><h2 className="font-semibold">Import Student Data</h2><p className="text-sm text-slate-600 mt-1">CSV or Excel with {app.identifier.toLowerCase()}, name, email, and optional WhatsApp mobile number</p></div></div><input id={`${app.id}-student-file`} type="file" accept=".csv,.xlsx,.xls,.xlsb,.ods,text/csv" className="hidden" onChange={event => onStudentFileChange(event.target.files?.[0] || null)} /><label htmlFor={`${app.id}-student-file`} className="block p-4 mb-4 text-center border-2 border-dashed border-slate-300 rounded-lg cursor-pointer hover:border-blue-400 hover:bg-blue-50">{studentFile ? studentFile.name : 'Choose CSV or Excel file'}</label><textarea value={studentText} onChange={event => onStudentTextChange(event.target.value)} className="w-full h-32 p-3 border border-slate-300 rounded-lg font-mono text-sm" placeholder={`${app.identifier},Student Name,Email ID,WhatsApp Mobile`} />{students.length > 0 && <div className="mt-4 p-4 bg-blue-50 rounded-lg border border-blue-200 text-sm text-blue-900">Loaded {students.length} students</div>}</div><div className="bg-white rounded-lg border border-slate-200 p-6"><div className="flex items-start gap-3 mb-4"><FileText className="w-5 h-5 text-blue-600" /><div><h2 className="font-semibold">Upload PDF Documents</h2><p className="text-sm text-slate-600 mt-1">Select PDF files or an entire folder. The {app.identifier.toLowerCase()} is matched from filenames only. Example: {app.example}. Use previously verified, correctly named PDFs. No OCR or PDF text extraction.</p></div></div><input id={`${app.id}-pdf-files`} type="file" accept=".pdf,application/pdf" multiple className="hidden" onChange={event => handleDocuments(event.target.files)} /><input id={`${app.id}-pdf-folder`} type="file" accept=".pdf,application/pdf" multiple className="hidden" {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)} onChange={event => handleDocuments(event.target.files)} /><div className="border-2 border-dashed border-slate-300 rounded-lg p-8 text-center"><Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" /><p className="text-sm text-slate-600">Choose PDF files or a folder</p><div className="flex justify-center gap-3 mt-3"><label htmlFor={`${app.id}-pdf-files`} className="px-3 py-2 bg-blue-50 text-blue-700 rounded cursor-pointer text-sm font-medium">Browse PDFs</label><label htmlFor={`${app.id}-pdf-folder`} className="px-3 py-2 bg-slate-100 rounded cursor-pointer text-sm font-medium">Choose Folder</label></div></div><div className="mt-4 space-y-2">{documentFiles.slice(0, 30).map((file, index) => <div key={`${file.name}-${index}`} className="flex items-center gap-2 p-2 bg-slate-50 rounded text-sm"><FileText className="w-4 h-4" /><span className="flex-1">{file.name}</span><button type="button" onClick={() => onDocumentFilesChange(documentFiles.filter((_, fileIndex) => fileIndex !== index))} className="text-slate-500 hover:text-red-600">Remove</button></div>)}{documentFiles.length > 30 && <p className="text-sm text-slate-500">Showing first 30 of {documentFiles.length} selected PDFs.</p>}{documentFiles.length === 0 && <p className="text-sm text-slate-500">No PDF files selected</p>}</div>{documents.length > 0 && <div className="mt-4 p-4 bg-green-50 rounded-lg border border-green-200 text-sm text-green-900">Indexed {documents.length} documents</div>}</div></div>;
}

function MatchView({ app, results, studentCount, documentCount }: { app:MailApp; results: MatchResult[]; studentCount: number; documentCount: number }) { const [problems,setProblems]=useState(false);const [page,setPage]=useState(0);const visible=problems?results.filter(r=>r.status!=='matched'):results;const currentPage=Math.min(page,Math.max(0,Math.ceil(visible.length/50)-1)); if (!results.length) return <Panel title="Match & Validate"><div className="p-8 text-center text-slate-600"><Clock className="w-10 h-10 mx-auto mb-3 text-slate-400" /><p>{studentCount} students and {documentCount} documents ready. Click Start Processing.</p></div></Panel>; const counts = { matched: results.filter(r => r.status === 'matched').length, missing: results.filter(r => r.status === 'missing_pdf').length, invalid: results.filter(r => r.status === 'invalid_email').length, duplicate: results.filter(r => r.status === 'duplicate').length }; return <div className="space-y-6"><h2 className="text-xl font-semibold">Match & Validate</h2><div className="grid grid-cols-2 lg:grid-cols-4 gap-4"><StatCard icon={CheckCircle} label="Matched" value={counts.matched} color="green" /><StatCard icon={AlertCircle} label="Missing PDF" value={counts.missing} color="orange" /><StatCard icon={XCircle} label="Invalid Email" value={counts.invalid} color="red" /><StatCard icon={AlertCircle} label="Duplicate" value={counts.duplicate} color="yellow" /></div><div className="bg-white rounded-lg border border-slate-200 overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50"><tr>{['Status', app.identifier, 'Name', 'Email', 'WhatsApp Mobile', 'Document', 'Error'].map(header => <th key={header} className="px-4 py-3 text-left font-semibold">{header}</th>)}</tr></thead><tbody>{visible.slice(currentPage*50,currentPage*50+50).map((result, index) => <tr key={`${result.enrollmentNo}-${index}`} className="border-t border-slate-200"><td className="px-4 py-3">{result.status}</td><td className="px-4 py-3 font-medium">{result.enrollmentNo}</td><td className="px-4 py-3">{result.name}</td><td className="px-4 py-3">{result.email}</td><td className="px-4 py-3">{result.whatsappMobile || '-'}</td><td className="px-4 py-3">{result.document || '-'}</td><td className="px-4 py-3 text-red-600">{result.error || '-'}</td></tr>)}</tbody></table></div><div className="flex gap-3 items-center flex-wrap"><button className="border rounded p-2" onClick={()=>{setProblems(!problems);setPage(0);}}>{problems?'Show all':'Show held records'} ({results.filter(r=>r.status!=='matched').length} held)</button><button disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Previous</button><span>Page {currentPage+1} / {Math.max(1,Math.ceil(visible.length/50))}</span><button disabled={(currentPage+1)*50>=visible.length} onClick={()=>setPage(currentPage+1)}>Next</button></div></div>; }
function DashboardView({ jobs }: { jobs: Job[] }) { return <div className="space-y-6"><h2 className="text-xl font-semibold">Dashboard</h2><div className="grid grid-cols-2 lg:grid-cols-4 gap-4"><StatCard icon={FileText} label="Total Records" value={jobs.reduce((sum, job) => sum + job.totalRecords, 0)} color="blue" /><StatCard icon={CheckCircle} label="Accepted by Resend" value={jobs.reduce((sum, job) => sum + job.sent, 0)} color="green" /><StatCard icon={AlertCircle} label="Failed / Unknown" value={jobs.reduce((sum, job) => sum + job.failed, 0)} color="red" /><StatCard icon={CheckCheck} label="Current Send Batch" value={jobs.length} color="emerald" /></div></div>; }
function DirectSendMonitor({batchId,results,busy}:{batchId:string;results:EmailResult[];busy:boolean}) {
  const counts={sent:results.filter(r=>r.status==='sent').length,failed:results.filter(r=>r.status==='failed').length,unknown:results.filter(r=>r.status==='unknown').length,notAttempted:results.filter(r=>r.status==='not_attempted').length};
  return <Panel title="Direct Send Results">{!batchId?<p className="text-slate-600">Direct-send results will appear here after you start a batch.</p>:<div className="space-y-4"><p className="text-sm text-slate-600">Send batch ID: <code>{batchId}</code>{busy?' · Sending; keep this page open.':''}</p><p className="text-sm text-slate-600">{counts.sent} accepted by Resend · {counts.failed} failed · {counts.unknown} unknown · {counts.notAttempted} not attempted</p>{results.length>0&&<div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50"><tr>{['Identifier','Name','Email','Status','Provider ID','Details'].map(header=><th key={header} className="px-3 py-2 text-left font-semibold">{header}</th>)}</tr></thead><tbody>{results.map((result,index)=><tr key={`${result.enrollmentNo}-${index}`} className="border-t border-slate-200"><td className="px-3 py-2">{result.enrollmentNo}</td><td className="px-3 py-2">{result.name}</td><td className="px-3 py-2">{result.email}</td><td className="px-3 py-2">{result.status}</td><td className="px-3 py-2">{result.providerMessageId||'-'}</td><td className="px-3 py-2 text-red-700">{result.error||'-'}</td></tr>)}</tbody></table></div>}{counts.unknown>0&&<p role="alert" className="bg-amber-50 text-amber-900 rounded p-3">Unknown outcomes may have reached the provider. Reconcile this batch in the send journal and Resend before starting another batch for these recipients.</p>}</div>}</Panel>;
}
function ReportsView({app,jobs,emailResults,matches,busy,campaignId}: {app:MailApp;jobs:Job[];emailResults:EmailResult[];matches:MatchResult[];busy:boolean;campaignId:string}) {
  function download(){const byId=new Map(emailResults.map(r=>[r.enrollmentNo,r]));const rows=matches.map(r=>{const sent=r.status==='matched'?byId.get(r.enrollmentNo):undefined;return {[app.identifier]:r.enrollmentNo,'Application':app.id,'Student Name':r.name,'Email':r.email,'PDF':r.document,'SHA-256':r.sha256||'','Validation':r.status,'Status':r.status==='matched'?sent?.status||'not_attempted':'held','Reason':r.error||sent?.error||'','Send Batch ID':campaignId, 'Provider ID':sent?.providerMessageId||'','Timestamp':sent?.timestamp||''};});const book=XLSX.utils.book_new();const add=(name:string,records:typeof rows)=>XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(records,{header:[app.identifier,'Application','Student Name','Email','PDF','SHA-256','Validation','Status','Reason','Send Batch ID','Provider ID','Timestamp']}),name);add('Master Report',rows);add('Held Records',rows.filter(r=>r.Status==='held'));add('Invalid Emails',rows.filter(r=>r.Validation==='invalid_email'||/malformed email|placeholder domain/.test(r.Reason)));add('Suspected Dummy',rows.filter(r=>r.Validation==='suspected_dummy'||r.Reason.includes('Possible placeholder')));add('Duplicates',rows.filter(r=>r.Validation==='duplicate'));add('Missing or Ambiguous PDF',rows.filter(r=>['missing_pdf','ambiguous_pdf'].includes(r.Validation)));add('Accepted',rows.filter(r=>r.Status==='sent'));add('Failed or Unknown',rows.filter(r=>['failed','unknown','not_attempted'].includes(r.Status)));XLSX.writeFile(book,`${app.id}_Report_${new Date().toISOString().slice(0,10)}.xlsx`);}
  return <Panel title="Reports"><div className="flex items-center justify-between"><p className="text-slate-600">{matches.length} validation records · export current direct-send results</p><button disabled={busy||!matches.length} onClick={download} className="inline-flex items-center gap-2 px-3 py-2 bg-blue-600 disabled:opacity-50 text-white rounded"><Download className="w-4 h-4"/>Download Excel</button></div>{jobs.length>0&&<p className="mt-4 text-sm">Current batch: {jobs[0].name} · {jobs[0].id}</p>}</Panel>;
}
function Panel({ title, children }: { title: string; children: React.ReactNode }) { return <div className="bg-white rounded-lg border border-slate-200 p-6"><h2 className="text-xl font-semibold mb-4">{title}</h2>{children}</div>; }
function StatCard({ icon: Icon, label, value, color }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string | number; color: string }) { const colors: Record<string, string> = { blue: 'bg-blue-50 text-blue-700', green: 'bg-green-50 text-green-700', red: 'bg-red-50 text-red-700', orange: 'bg-orange-50 text-orange-700', yellow: 'bg-yellow-50 text-yellow-700', emerald: 'bg-emerald-50 text-emerald-700' }; return <div className={`${colors[color]} rounded-lg border border-slate-200 p-5`}><div className="flex justify-between"><div><p className="text-sm font-medium">{label}</p><p className="text-3xl font-semibold text-slate-900 mt-2">{value}</p></div><Icon className="w-7 h-7" /></div></div>; }
