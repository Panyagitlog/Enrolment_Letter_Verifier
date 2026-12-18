import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import security from './electron/services/release-security.cjs';
const rl=createInterface({input:stdin,output:stdout});
const cmd=(s)=>execFileSync('cmd.exe',['/d','/s','/c',s],{stdio:'inherit',env:process.env});
const validVersion=s=>/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(s);
function newer(a,b){const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i];return false;}
async function writeReleaseMetadata(file,version,appId,key,pub,thumb){
 const stat=fs.statSync(file);
 await security.verifyPublisher(file,thumb);
 const payload=JSON.stringify({appId,platform:'win32',arch:'x64',version,files:[{name:path.basename(file),size:stat.size,sha512:await security.sha(file)}]});
 const envelope={payload,signature:crypto.sign(null,Buffer.from(payload),key).toString('base64')};
 security.manifest(envelope,pub);
 const sidecar=file+'.release.json';
 fs.writeFileSync(sidecar,JSON.stringify(envelope),{flag:'wx'});
 return sidecar;
}
async function main(){
 if(process.platform!=='win32')throw Error('Run this helper on the Windows developer computer.');
 if(!fs.existsSync('package.json')||!fs.existsSync('scripts/create-release.mjs'))throw Error('Copy BOTH helper files into the Lot Lens project folder containing package.json.');
 if(!fs.existsSync('.env'))throw Error('Your existing .env is missing. Restore the RTHC public client configuration first.');
 process.loadEnvFile('.env');
 const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));
 if(!validVersion(pkg.version)||pkg.build?.appId!=='com.dmcfs.desktop'||!pkg.scripts?.release)throw Error('Unexpected project configuration.');
 if(!process.env.VITE_SUPABASE_URL||!process.env.VITE_SUPABASE_ANON_KEY)throw Error('Existing Supabase public client configuration is incomplete.');
 const keyDir=path.join(process.env.LOCALAPPDATA||process.env.USERPROFILE,'LotLensDeveloper','v4');
 const keyPath=path.join(keyDir,'release-private.pem');
 fs.mkdirSync(keyDir,{recursive:true});
 if(!fs.existsSync(keyPath)){
   const pair=crypto.generateKeyPairSync('ed25519');
   fs.writeFileSync(keyPath,pair.privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx',mode:0o600});
   console.log('New v4 signing key created outside the source project. Back it up securely. Never distribute it.');
 }
 const key=crypto.createPrivateKey(fs.readFileSync(keyPath));
 if(key.asymmetricKeyType!=='ed25519')throw Error('The existing key is not Ed25519.');
 const pub=crypto.createPublicKey(key).export({type:'spki',format:'der'}).toString('base64');
 if(process.env.VITE_LOTLENS_RELEASE_PUBLIC_KEY!==pub){
  console.log('\nONE-TIME CLOUD SIGNING SETUP\nOpen Supabase Edge Function Secrets for project gnpsoecwffuvovqhbgfh.\nName: LOTLENS_RELEASE_PUBLIC_KEY_V4\nValue: '+pub+'\nOnly the public key is copied; keep your private key on this computer.');
  console.log('All installed clients must receive a new baseline with this key before automatic updates.');
  if((await rl.question('Have you configured this public key in the Lot Lens cloud secret? [y/N] ')).trim().toLowerCase()!=='y')return;
 }
 const candidates=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; $c=@(Get-ChildItem -Path Cert:\\CurrentUser\\My,Cert:\\LocalMachine\\My -CodeSigningCert | Where-Object {$_.HasPrivateKey -and $_.NotBefore -le (Get-Date) -and $_.NotAfter -gt (Get-Date)} | Select-Object Subject,Thumbprint -Unique); ConvertTo-Json -InputObject $c -Compress"],{encoding:'utf8'}).trim()||'[]');
 const certs=Array.isArray(candidates)?candidates:[candidates];
 const existing=(process.env.VITE_LOTLENS_PUBLISHER_THUMBPRINT||'').replace(/\s/g,'').toUpperCase();
 const external=Boolean(process.env.WIN_CSC_LINK||process.env.CSC_LINK||pkg.build?.win?.sign||pkg.build?.win?.azureSignOptions);
 let thumb=existing;
 if(!thumb){
  if(!certs.length)throw Error('No current Windows code-signing certificate with a private key was found. Configure an authorized signing certificate/service and its thumbprint first. No build was attempted.');
  console.log('Available signing certificates:');certs.forEach((c,i)=>console.log(`${i+1}. ${c.Subject} [${c.Thumbprint}]`));
  const selection=await rl.question('Select the authorized company signing certificate number: '); const c=certs[Number(selection)-1]; if(!c)throw Error('No certificate selected.');thumb=c.Thumbprint.toUpperCase();
 }
 if(!/^[A-F0-9]{40}$/.test(thumb))throw Error('Invalid publisher certificate thumbprint.');
 if(!external&&!certs.some(c=>c.Thumbprint.toUpperCase()===thumb))throw Error('The pinned publisher certificate is not available in the Windows certificate stores. Configure your approved signing provider.');
 if(!external&&pkg.build.win.certificateSha1&&pkg.build.win.certificateSha1.toUpperCase()!==thumb)throw Error('Existing builder certificate does not match the trusted publisher.');
 const existingInstaller=path.join('release',`Enrolment-Letter-Verifier-Setup-${pkg.version}.exe`);
 const existingMetadata=existingInstaller+'.release.json';
 if(fs.existsSync(existingInstaller)&&!fs.existsSync(existingMetadata)){
  console.log(`Found an existing signed installer without release metadata: ${path.resolve(existingInstaller)}`);
  if((await rl.question('Create the missing .release.json beside this verified EXE? [Y/n] ')).trim().toLowerCase()!=='n'){
   const sidecar=await writeReleaseMetadata(existingInstaller,pkg.version,pkg.build.appId,key,pub,thumb);
   console.log(`\nREADY: ${path.resolve(existingInstaller)}\nMetadata: ${path.resolve(sidecar)}\nSelect only this EXE in Release Manager.`);
   try{execFileSync('explorer.exe',[path.resolve('release')],{windowsHide:true,stdio:'ignore'});}catch{console.log('Release folder could not be opened automatically. Open it manually if needed.');}
   return;
  }
 }
 const existsRelease=v=>['','.release.json'].some(ext=>fs.existsSync(path.join('release',`Enrolment-Letter-Verifier-Setup-${v}.exe${ext}`)));
 let suggested=pkg.version;while(existsRelease(suggested))suggested=suggested.split('.').map((n,i)=>i===2?Number(n)+1:n).join('.');
 console.log(`Current source version: ${pkg.version}`);
 const v=(await rl.question(`Release version [${suggested}]: `)).trim()||suggested;
 if(!validVersion(v)||(v!==pkg.version&&!newer(v,pkg.version)))throw Error('Use the current source version or a newer version.');
 const out=path.join('release',`Enrolment-Letter-Verifier-Setup-${v}.exe`);
 if(existsRelease(v))throw Error('That release output already exists. Use a newer version or keep the existing release.');
 console.log('This creates a signed installer and its local signature only. It does not publish a release.');
 if((await rl.question('Continue with build? [y/N] ')).trim().toLowerCase()!=='y')return;
 // Preserve the rest of .env verbatim; update only the two public trust settings.
 let envText=fs.readFileSync('.env','utf8');
 for(const [k,val] of Object.entries({VITE_LOTLENS_RELEASE_PUBLIC_KEY:pub,VITE_LOTLENS_PUBLISHER_THUMBPRINT:thumb})){
  const rx=new RegExp(`^\\s*${k}\\s*=.*$`,'m');envText=rx.test(envText)?envText.replace(rx,`${k}=${val}`):envText.trimEnd()+`\n${k}=${val}\n`;
  process.env[k]=val;
 }
 fs.writeFileSync('.env',envText);
 process.env.LOTLENS_RELEASE_PRIVATE_KEY_PATH=keyPath;
 if(!external&&!pkg.build.win.certificateSha1)cmd(`npm pkg set build.win.certificateSha1=${thumb}`);
 if(v!==pkg.version)cmd(`npm version ${v} --no-git-tag-version`);
 if(!fs.existsSync('node_modules/electron-builder/out/cli/cli.js'))cmd('npm ci');
 cmd('npm run release');
 if(!fs.existsSync(out))throw Error('Release command did not produce the expected installer.');
 console.log(`\nREADY: ${path.resolve(out)}\nSelect this EXE using the Superadmin Release Manager. The installed app must already trust the same signing keys.`);
 try{execFileSync('explorer.exe',[path.resolve('release')],{windowsHide:true,stdio:'ignore'});}catch{console.log('Release folder could not be opened automatically. Open it manually if needed.');}
}
try{await main();}catch(e){console.error(e.message);process.exitCode=1;}finally{rl.close();}
