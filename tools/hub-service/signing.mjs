// Local Windows publisher only. Never included in the consumer bundle.
import { generateKeyPairSync,createPrivateKey,createPublicKey,sign,verify,createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
export const sha=b=>createHash('sha256').update(b).digest('hex');
const dpapi=(mode,buf)=>execFileSync('pwsh.exe',['-NoProfile','-NonInteractive','-Command',
  '$ErrorActionPreference="Stop"; $in=[Console]::OpenStandardInput(); $ms=[IO.MemoryStream]::new();$in.CopyTo($ms);'+
  '$out=[Security.Cryptography.ProtectedData]::'+mode+'($ms.ToArray(),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);[Console]::OpenStandardOutput().Write($out)'
],{input:buf,windowsHide:true});
export function signer(create=false) {
  const dir=path.join(process.env.LOCALAPPDATA,'PoseStudio','Credentials');
  const name=path.join(dir,'hub-preview-signing.dpapi');
  if(create&&!fs.existsSync(name)){
    fs.mkdirSync(dir,{recursive:true});
    const pair=generateKeyPairSync('ed25519');
    fs.writeFileSync(name,dpapi('Protect',pair.privateKey.export({type:'pkcs8',format:'der'})),{flag:'wx'});
  }
  const privateKey=createPrivateKey({key:dpapi('Unprotect',fs.readFileSync(name)),type:'pkcs8',format:'der'});
  const pub=createPublicKey(privateKey);
  return {
    publicKey:pub.export({format:'pem',type:'spki'}),
    verifyKey:pub.export({format:'der',type:'spki'}).toString('base64'),
    sign:text=>sign(null,Buffer.from(text),privateKey).toString('base64'),
    valid:(text,sig)=>verify(null,Buffer.from(text),pub,Buffer.from(sig,'base64'))
  };
}
