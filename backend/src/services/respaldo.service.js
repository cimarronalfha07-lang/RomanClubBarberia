import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {diagnosticoRespaldo} from '../utils/diagnostico-respaldo.js';
const backend=fileURLToPath(new URL('../../',import.meta.url));
export function respaldoPendiente(status,now=Date.now()){
 const last=Date.parse(status?.snapshotAt||status?.uploadedAt);return !status?.ok||!Number.isFinite(last)||now-last>=24*60*60*1000;
}
export function iniciarRespaldos(){
 if(process.env.BACKUP_R2_ENABLED!=='true')return ()=>{};
 let running=false,stopped=false;
 const tick=async()=>{
  if(running||stopped)return;running=true;
  try{
   const base=process.env.BACKUP_DIR||path.join(backend,'.local-backups/backups');
   let status;try{status=JSON.parse(await readFile(path.join(base,'r2-status.json'),'utf8'));}catch{/* Missing/invalid status requires a backup. */}
   if(!respaldoPendiente(status))return;
   await new Promise(resolve=>{
    const child=spawn(process.execPath,[path.join(backend,'scripts/backup-r2.mjs')],{cwd:backend,windowsHide:true,stdio:['ignore','pipe','pipe']});
    // Child messages are fixed strings, never credentials or database contents.
    let error='';child.stdout.on('data',()=>{});child.stderr.on('data',b=>{error=(error+b).slice(-10000);});
    child.once('error',()=>{console.error('No se pudo ejecutar el respaldo R2.');resolve();});
    child.once('close',code=>{if(code!==0){let detail;try{detail=JSON.parse(error.split(/\r?\n/).find(line=>line.startsWith('{')));}catch{/* Never print raw child stderr. */}console.error(diagnosticoRespaldo(detail?.stage,detail));}console[code===0?'log':'error'](code===0?'Respaldo R2 completado y verificado.':'Falló el respaldo R2; se reintentará en una hora.');resolve();});
   });
  }catch{console.error('No se pudo revisar el estado del respaldo R2.');}
  finally{running=false;}
 };
 const initial=setTimeout(()=>void tick(),30000),timer=setInterval(()=>void tick(),60*60*1000);initial.unref();timer.unref();
 console.log('Respaldos R2 activos: primera revisión en 30 segundos, copia cada 24 horas y reintento por hora.');
 return ()=>{stopped=true;clearTimeout(initial);clearInterval(timer);};
}
