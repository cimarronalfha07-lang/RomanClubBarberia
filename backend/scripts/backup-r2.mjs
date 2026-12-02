import 'dotenv/config';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {readFile,writeFile,rename,unlink,mkdir} from 'node:fs/promises';
import {backend,base} from './backup-lib.mjs';
import {configuracionR2,subirRespaldo} from './backup-r2-lib.mjs';
import {pool} from '../src/config/db.js';
import {codigoRespaldo} from '../src/utils/diagnostico-respaldo.js';

// Runs in a separate process so compression/encryption never block API requests.
async function crear(){
 return new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[path.join(backend,'scripts/backup.mjs')],{cwd:backend,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let output='',error='';child.stdout.on('data',b=>{output=(output+b).slice(-10000);});child.stderr.on('data',b=>{error=(error+b).slice(-10000);});
  const timeout=setTimeout(()=>{child.kill();reject(new Error('El respaldo excedió el tiempo máximo.'));},30*60*1000);
  child.on('error',()=>{clearTimeout(timeout);reject(new Error('No se pudo ejecutar el respaldo.'));});
  child.on('close',code=>{clearTimeout(timeout);if(code!==0){let detail;try{detail=JSON.parse(error.split(/\r?\n/).find(line=>line.startsWith('{')));}catch{/* Unrecognized child output is never printed. */}return reject(Object.assign(new Error('Falló la creación del respaldo.'),{code:codigoRespaldo(detail),backupStage:detail?.stage}));}try{resolve(JSON.parse(output.split(/\r?\n/).find(line=>line.startsWith('{'))));}catch{reject(new Error('El respaldo no devolvió confirmación.'));}});
 });
}
let connection,locked=false,stage='configuración';
const lock='rc_backup_'+process.env.DB_NAME;
try{
 configuracionR2();await mkdir(base,{recursive:true,mode:0o700});
 stage='conexión MySQL';
 connection=await pool.getConnection();
 const [[result]]=await connection.query('SELECT GET_LOCK(?,0) acquired',[lock]);
 locked=Number(result.acquired)===1;if(!locked)throw Object.assign(new Error('Ya existe un respaldo en ejecución.'),{code:'BACKUP_BUSY'});
 const pending=path.join(base,'r2-pending.json');
 let data;
 try{data=JSON.parse(await readFile(pending,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
 stage='crear copia local';if(!data){data=await crear();data.createdAt=new Date().toISOString();await writeFile(pending,JSON.stringify(data),{mode:0o600});}
 const file=path.resolve(data.archivo);
 if(path.dirname(file)!==base||!/^roman-club-[\dTZ-]+\.rcbackup$/.test(path.basename(file)))throw new Error('Ruta de respaldo inválida.');
 stage='subida y verificación R2';const remote=await subirRespaldo(file);
 stage='confirmación local';
 const status={ok:true,uploadedAt:new Date().toISOString(),snapshotAt:data.createdAt,backup:path.basename(file),bytes:data.bytes,...remote};
 const tmp=path.join(base,'r2-status.tmp');await writeFile(tmp,JSON.stringify(status,null,2),{mode:0o600});await rename(tmp,path.join(base,'r2-status.json'));
 // Only these generated files are removed, and only after verified remote upload.
 await unlink(pending);await unlink(file);await unlink(file+'.sha256').catch(()=>{});
 console.log('Respaldo R2 completado y verificado.');
}catch(e){console.error(JSON.stringify({backupFailure:true,stage:e.backupStage||stage,code:codigoRespaldo(e)}));process.exitCode=1;}
finally{if(connection){if(locked)await connection.query('SELECT RELEASE_LOCK(?)',[lock]).catch(()=>{});connection.release();}await pool.end();}
