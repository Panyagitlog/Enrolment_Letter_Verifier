import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import security from '../electron/services/release-security.cjs';
if(process.platform!=='win32')throw Error('Build the signed installer on Windows.');
if(fs.existsSync('.env'))process.loadEnvFile('.env');
const pkg=JSON.parse(await fsp.readFile('package.json','utf8'));
security.version(pkg.version);
const privatePath=process.env.LOTLENS_RELEASE_PRIVATE_KEY_PATH;
const pub=process.env.VITE_LOTLENS_RELEASE_PUBLIC_KEY,thumb=process.env.VITE_LOTLENS_PUBLISHER_THUMBPRINT;
if(!privatePath||!pub||!thumb)throw Error('Run Build-Update.cmd first to configure signing.');
const key=crypto.createPrivateKey(await fsp.readFile(privatePath));
if(key.asymmetricKeyType!=='ed25519'||crypto.createPublicKey(key).export({type:'spki',format:'der'}).toString('base64')!==pub)throw Error('Signing keys do not match.');
const name=`Enrolment-Letter-Verifier-Setup-${pkg.version}.exe`;
const out=path.resolve('release',name),sidecar=out+'.release.json';
if(fs.existsSync(out)||fs.existsSync(sidecar))throw Error('Release already exists. Build a higher version.');
const run=cmd=>execFileSync('cmd.exe',['/d','/s','/c',cmd],{stdio:'inherit'});
run('npm.cmd run build');
const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'lotlens-build-'));
try{
 const builder=path.resolve('node_modules','electron-builder','out','cli','cli.js');
 execFileSync(process.execPath,[builder,'--win','nsis','--x64','--publish','never',`--config.directories.output=${dir}`],{stdio:'inherit'});
 const file=path.join(dir,name);
 await security.verifyPublisher(file,thumb);
 const payload=JSON.stringify({appId:pkg.build.appId,platform:'win32',arch:'x64',version:pkg.version,files:[{name,size:(await fsp.stat(file)).size,sha512:await security.sha(file)}]});
 const envelope={payload,signature:crypto.sign(null,Buffer.from(payload),key).toString('base64')};
 security.manifest(envelope,pub);
 await fsp.mkdir('release',{recursive:true});
 await fsp.copyFile(file,out,fs.constants.COPYFILE_EXCL);
 try{await fsp.writeFile(sidecar,JSON.stringify(envelope),{flag:'wx'});}catch(e){await fsp.rm(out,{force:true});throw e;}
 console.log(`\nREADY: ${out}\nSelect only the EXE in Release Manager. Keep the automatically generated .release.json beside it. Only the installer is uploaded.`);
}finally{await fsp.rm(dir,{recursive:true,force:true});}
