const crypto = require('node:crypto');
const fs = require('node:fs');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);
const version = s => { if (typeof s !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(s)) throw Error('Invalid release version.'); const a=s.split('.').map(Number); if (!a.every(Number.isSafeInteger)) throw Error('Invalid version.'); return a; };
const compare = (a,b) => { const x=version(a),y=version(b); for(let i=0;i<3;i++) if(x[i]!==y[i]) return Math.sign(x[i]-y[i]); return 0; };
const sha = p => new Promise((resolve,reject)=>{const h=crypto.createHash('sha512'),s=fs.createReadStream(p);s.on('data',c=>h.update(c));s.on('error',reject);s.on('end',()=>resolve(h.digest('base64')));});
function manifest(envelope,key) {
  if (!key || !envelope || typeof envelope.payload!=='string' || envelope.payload.length>20000 || typeof envelope.signature!=='string') throw Error('Trusted release signing is not configured or metadata is invalid.');
  const publicKey=crypto.createPublicKey({key:Buffer.from(key,'base64'),format:'der',type:'spki'});
  if(publicKey.asymmetricKeyType!=='ed25519'||!crypto.verify(null,Buffer.from(envelope.payload,'utf8'),publicKey,Buffer.from(envelope.signature,'base64'))) throw Error('Release signature invalid.');
  const m=JSON.parse(envelope.payload); version(m.version);
  if(m.appId!=='com.dmcfs.desktop'||m.platform!=='win32'||m.arch!=='x64'||!Array.isArray(m.files)||m.files.length<1||m.files.length>3) throw Error('Incompatible release.');
  const expected=`Enrolment-Letter-Verifier-Setup-${m.version}.exe`;
  const names=new Set();
  for(const f of m.files){if(![expected,'latest.yml',expected+'.blockmap'].includes(f.name)||names.has(f.name)||!Number.isSafeInteger(f.size)||f.size<=0||f.size>2*1024**3||typeof f.sha512!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(f.sha512)) throw Error('Invalid artifact metadata.');names.add(f.name);}
  if(!names.has(expected)||(names.size>1&&!names.has('latest.yml'))) throw Error('Missing installer or manifest.');
  return m;
}
async function verifyPublisher(file, thumbprint) {
  if(process.platform!=='win32') throw Error('Installer verification requires Windows.');
  if(!/^[0-9a-f]{40}$/i.test(thumbprint||'')) throw Error('Publisher certificate thumbprint is not configured.');
  const script="$ErrorActionPreference='Stop'; $s=Get-AuthenticodeSignature -LiteralPath $env:LOTLENS_VERIFY_FILE; if(-not $s.SignerCertificate){throw 'No signer certificate was found.'}; $thumb=$s.SignerCertificate.Thumbprint; if($thumb.ToUpper() -ne $env:LOTLENS_VERIFY_THUMBPRINT.ToUpper()){throw 'Unexpected installer publisher.'}; if(@('Valid','UnknownError','NotTrusted') -notcontains [string]$s.Status){throw ('Invalid installer signature status: '+$s.Status)}; $thumb";
  const {stdout}=await exec('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{env:{...process.env,LOTLENS_VERIFY_FILE:file,LOTLENS_VERIFY_THUMBPRINT:thumbprint},windowsHide:true,timeout:60000});
  if(stdout.trim().toUpperCase()!==thumbprint.toUpperCase()) throw Error('Unexpected installer publisher.');
}
module.exports={version,compare,sha,manifest,verifyPublisher};
