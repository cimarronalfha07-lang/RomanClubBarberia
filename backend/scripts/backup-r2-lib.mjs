import {S3Client,GetObjectCommand} from '@aws-sdk/client-s3';
import {Upload} from '@aws-sdk/lib-storage';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {sha} from './backup-lib.mjs';

export function configuracionR2(env=process.env){
 const {BACKUP_R2_ENDPOINT:endpoint,BACKUP_R2_BUCKET:bucket,BACKUP_R2_ACCESS_KEY_ID:accessKeyId,BACKUP_R2_SECRET_ACCESS_KEY:secretAccessKey,BACKUP_ENCRYPTION_KEY:key}=env;
 if(!/^https:\/\/[a-f0-9]{32}(?:\.(?:eu|fedramp))?\.r2\.cloudflarestorage\.com\/?$/.test(endpoint||''))throw Object.assign(new Error('Revisa BACKUP_R2_ENDPOINT: usa el endpoint S3 de tu cuenta R2.'),{code:'R2_ENDPOINT'});
 if(!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket||'')||!accessKeyId||!secretAccessKey)throw Object.assign(new Error('Completa las variables BACKUP_R2 del bucket privado.'),{code:'R2_CREDENTIALS'});
 if(!/^[a-fA-F0-9]{64}$/.test(key||''))throw Object.assign(new Error('Configura BACKUP_ENCRYPTION_KEY y guarda una copia privada fuera de Railway.'),{code:'BACKUP_KEY'});
 return {bucket,client:{region:'auto',endpoint,credentials:{accessKeyId,secretAccessKey},maxAttempts:3,requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'}};
}

// Full read-back detects truncated/corrupted uploads before any local copy is removed.
export async function verificarRemoto(client,bucket,key,expected){
 const remote=await client.send(new GetObjectCommand({Bucket:bucket,Key:key}),{abortSignal:AbortSignal.timeout(10*60*1000)});
 const hash=createHash('sha256');for await(const chunk of remote.Body)hash.update(chunk);
 if(hash.digest('hex')!==expected)throw new Error('La copia remota no coincide; se conserva la copia local.');
}
export async function subirRespaldo(file){
 const cfg=configuracionR2(),client=new S3Client(cfg.client),key='daily/'+path.basename(file);
 try{
  const checksum=await sha(file);
  const upload=new Upload({client,params:{Bucket:cfg.bucket,Key:key,Body:createReadStream(file),ContentType:'application/octet-stream',Metadata:{sha256:checksum}},queueSize:1,partSize:5*1024*1024,leavePartsOnError:false});
  const timeout=setTimeout(()=>void upload.abort(),30*60*1000);
  try{await upload.done();}finally{clearTimeout(timeout);}
  await verificarRemoto(client,cfg.bucket,key,checksum);
  return {key,sha256:checksum};
 }finally{client.destroy();}
}
