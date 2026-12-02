import 'dotenv/config';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdir,readFile,writeFile,lstat,readdir,rm,open,appendFile} from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {createHash,randomBytes,randomUUID,createCipheriv,createDecipheriv} from 'node:crypto';
import {spawn} from 'node:child_process';
import {Readable} from 'node:stream';
import {createInterface} from 'node:readline';
import {codigoExportador} from '../src/utils/diagnostico-respaldo.js';
export const backend=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const base=path.resolve(process.env.BACKUP_DIR||path.join(backend,'.local-backups/backups'));
export const keyFile=path.resolve(process.env.BACKUP_KEY_FILE||path.join(backend,'.local-backups/backup-recovery.key'));
const magic=Buffer.from('RCBACK01');
export async function sha(file){const h=createHash('sha256');for await(const b of createReadStream(file))h.update(b);return h.digest('hex');}
export async function run(bin,args,{stdin}={}){
  return new Promise((resolve,reject)=>{
    const child=spawn(bin,args,{windowsHide:true,stdio:[stdin?'pipe':'ignore','pipe','pipe']});let output='',error='';
    child.stdout.on('data',b=>{output+=b;if(output.length>2_000_000)child.kill();});child.stderr.on('data',b=>{error+=b;if(error.length>20000)error=error.slice(-20000);});
    child.on('error',()=>reject(Object.assign(new Error('No se pudo ejecutar '+path.basename(bin)+'. Revisa su instalación.'),{code:'BACKUP_TOOL_MISSING'})));
    child.on('close',code=>code===0?resolve(output):reject(Object.assign(new Error(path.basename(bin)+' terminó con código '+code+'. No se muestran argumentos ni detalles que puedan contener datos privados.'),{code:codigoExportador(error)})));
    if(stdin){stdin.on('error',()=>child.stdin.destroy());child.stdin.on('error',()=>{});stdin.pipe(child.stdin);}
  });
}
export async function workDir(){await mkdir(base,{recursive:true,mode:0o700});const dir=path.join(base,'.work-'+randomUUID());await mkdir(dir,{mode:0o700});return dir;}
export async function removeWork(dir){const resolved=path.resolve(dir);if(path.dirname(resolved)!==base||!path.basename(resolved).startsWith('.work-'))throw new Error('Carpeta temporal fuera del área permitida.');await rm(resolved,{recursive:true,force:true});}
export async function getKey({crear=true}={}){
  const configured=process.env.BACKUP_ENCRYPTION_KEY;
  if(configured){if(!/^[a-fA-F0-9]{64}$/.test(configured))throw new Error('BACKUP_ENCRYPTION_KEY debe contener 64 caracteres hexadecimales.');return Buffer.from(configured,'hex');}
  await mkdir(path.dirname(keyFile),{recursive:true,mode:0o700});
  try {const key=Buffer.from((await readFile(keyFile,'utf8')).trim(),'hex');if(key.length!==32)throw new Error('La clave de recuperación no es válida.');return key;}
  catch(e){if(e.code!=='ENOENT'||!crear)throw e;const key=randomBytes(32);await writeFile(keyFile,key.toString('hex')+'\n',{mode:0o600,flag:'wx'});return key;}
}
export async function encrypt(source,target,key){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);await writeFile(target,Buffer.concat([magic,iv]),{flag:'wx',mode:0o600});await pipeline(createReadStream(source),cipher,createWriteStream(target,{flags:'a'}));await appendFile(target,cipher.getAuthTag());}
export async function decrypt(source,target,key){
 const fd=await open(source,'r');let size,header,tag;
 try {size=(await fd.stat()).size;if(size<36)throw new Error('Copia incompleta.');header=Buffer.alloc(20);tag=Buffer.alloc(16);await fd.read(header,0,20,0);await fd.read(tag,0,16,size-16);}finally{await fd.close();}
 if(!header.subarray(0,8).equals(magic))throw new Error('Formato de copia no reconocido.');
 const decipher=createDecipheriv('aes-256-gcm',key,header.subarray(8));decipher.setAuthTag(tag);
 await pipeline(createReadStream(source,{start:20,end:size-17}),decipher,createWriteStream(target,{flags:'wx',mode:0o600}));
}
export async function clientConfig(dir,{user=process.env.DB_USER,password=process.env.DB_PASSWORD}={}){
 const esc=v=>String(v??'').replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\n/g,'\\n').replace(/\r/g,'\\r');
 const file=path.join(dir,'client-'+randomUUID()+'.cnf');await writeFile(file,'[client]\nhost="'+esc(process.env.DB_HOST||'localhost')+'"\nport='+Number(process.env.DB_PORT||3306)+'\nuser="'+esc(user)+'"\npassword="'+esc(password)+'"\n',{mode:0o600,flag:'wx'});return file;
}
export function dumpBinary(){return process.env.DB_DUMP_BIN||(process.platform==='win32'?'C:/xampp/mysql/bin/mysqldump.exe':'mariadb-dump');}
export function clientBinary(){return process.env.DB_CLIENT_BIN||(process.platform==='win32'?'C:/xampp/mysql/bin/mysql.exe':'mariadb');}
// Only used after AES authentication and manifest integrity verification. Older
// MySQL/MariaDB clients cannot parse mariadb-dump's first-line sandbox directive.
// Skip that exact client directive; preserve every SQL statement and row.
export function sqlRestauracion(file){
 return Readable.from((async function*(){
  const source=createReadStream(file,{encoding:'utf8'}),lines=createInterface({input:source,crlfDelay:Infinity});
  let first=true;
  try{for await(const line of lines){const sandbox=first&&/^\/\*M!999999\\- enable the sandbox mode \*\/\s*$/.test(line);first=false;if(!sandbox)yield line+'\n';}}
  finally{lines.close();source.destroy();}
 })());
}
export function transporteCliente(bin,env=process.env){
 // MariaDB 11.4 tries TLS certificate verification against MySQL's auto-generated
 // certificate. Only on Railway's authenticated, WireGuard-encrypted private
 // network use that transport directly, just like the application's MySQL pool.
 // Never apply this to public proxies, external hosts or arbitrary executables.
 const privateRailway=env.RAILWAY_PROJECT_ID&&env.RAILWAY_ENVIRONMENT_ID&&/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.railway\.internal$/.test(env.DB_HOST||'');
 return privateRailway&&/^mariadb(?:-dump)?(?:\.exe)?$/i.test(path.basename(bin))?['--skip-ssl']:[];
}
export async function copyTree(source,target){
 const info=await lstat(source).catch(e=>{if(e.code==='ENOENT')return null;throw e;});if(!info)return;
 if(info.isSymbolicLink())throw new Error('No se incluyen enlaces simbólicos en las copias.');
 if(info.isDirectory()){await mkdir(target,{recursive:true,mode:0o700});for(const name of await readdir(source)){if(name==='.optimized')continue;await copyTree(path.join(source,name),path.join(target,name));}}
 else {const bytes=await readFile(source);if(source.endsWith('.json'))JSON.parse(bytes.toString('utf8'));await writeFile(target,bytes,{flag:'wx',mode:0o600});}
}
export async function fileList(dir,prefix=''){let files=[];for(const name of await readdir(path.join(dir,prefix))){const rel=path.posix.join(prefix,name),abs=path.join(dir,rel);const info=await lstat(abs);if(info.isSymbolicLink())throw new Error('Enlace no permitido.');if(info.isDirectory())files.push(...await fileList(dir,rel));else files.push({path:rel,size:info.size,sha256:await sha(abs)});}return files;}
export async function unpack(archive,target){
 const entries=(await run('tar',['-tzf',archive])).split(/\r?\n/).filter(Boolean);
 if(entries.some(p=>p.includes('\\')||p.includes(':')||p.startsWith('/')||p.split('/').includes('..')))throw new Error('Rutas inválidas en la copia.');
 const listing=(await run('tar',['-tvzf',archive])).split(/\r?\n/).filter(Boolean);if(listing.some(line=>!['-','d'].includes(line[0])))throw new Error('Tipos de archivo no permitidos en la copia.');
 await mkdir(target,{recursive:true,mode:0o700});await run('tar',['-xzf',archive,'-C',target]);
 const manifest=JSON.parse(await readFile(path.join(target,'manifest.json'),'utf8'));
 if(manifest.version!==1||!Array.isArray(manifest.files))throw new Error('Manifiesto inválido.');
 for(const f of manifest.files){const abs=path.resolve(target,f.path);if(!abs.startsWith(path.resolve(target)+path.sep)||await sha(abs)!==f.sha256)throw new Error('Falló la integridad de un archivo.');}
 return manifest;
}
export async function dumpRows(file){const text=await readFile(file,'utf8'),rows={};if(/^(?:USE |CREATE DATABASE|DROP DATABASE)/im.test(text))throw new Error('El SQL contiene instrucciones fuera de una base aislada.');
 for(const line of text.split(/\r?\n/)){const table=/^CREATE TABLE `([^`]+)`/.exec(line);if(table)rows[table[1]]=0;const row=/^INSERT INTO `([^`]+)`/.exec(line);if(row)rows[row[1]]=(rows[row[1]]||0)+1;}return rows;}
