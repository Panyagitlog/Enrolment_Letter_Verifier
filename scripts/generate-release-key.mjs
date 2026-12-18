import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const target=process.argv[2];
if(!target||!path.isAbsolute(target))throw Error('Provide an absolute private key path outside the repository.');
const rel=path.relative(process.cwd(),target);if(!path.isAbsolute(rel)&&!rel.startsWith('..'+path.sep)&&rel!=='..')throw Error('Keep the private key outside the repository.');
const pair=crypto.generateKeyPairSync('ed25519');
fs.writeFileSync(target,pair.privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx',mode:0o600});
console.log('Public key (copy to VITE_LOTLENS_RELEASE_PUBLIC_KEY and LOTLENS_RELEASE_PUBLIC_KEY):\n'+pair.publicKey.export({type:'spki',format:'der'}).toString('base64'));
