import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {mkdir,lstat,chown,chmod} from 'node:fs/promises';
import {configurarEntornoRailway} from './runtime-env.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),backend=path.join(root,'backend');
process.chdir(backend);
createRequire(path.join(backend,'package.json'))('dotenv').config();
configurarEntornoRailway(process.env,root);
try{
  const {validarEntornoSeguro}=await import('../backend/src/config/entorno-seguro.js');
  validarEntornoSeguro();
  const {correoConfigurado}=await import('../backend/src/services/correo.service.js');
  if(!correoConfigurado())console.warn('Correo pendiente: la web pública puede iniciar; el acceso y la recuperación requieren configurar el envío de códigos.');
  if(process.platform==='linux' && process.getuid()===0){
    const base='/data';
    const directories=[base,process.env.UPLOADS_PATH,process.env.WHATSAPP_AUTH_PATH,process.env.BACKUP_DIR,path.dirname(process.env.BACKUP_KEY_FILE)];
    for(const target of directories){
      const absolute=path.resolve(target);
      if(absolute!==base&&!absolute.startsWith(base+path.sep))throw new Error('El arranque sin privilegios requiere almacenamiento dentro de /data.');
      const chain=absolute===base?[base]:[base,...absolute.slice(base.length+1).split('/').map((_,i,parts)=>path.join(base,...parts.slice(0,i+1)))];
      for(const directory of chain){
        await mkdir(directory,{recursive:true,mode:0o700});
        const info=await lstat(directory);
        if(info.isSymbolicLink()||!info.isDirectory())throw new Error('El almacenamiento no admite enlaces simbólicos.');
        await chown(directory,1000,1000);await chmod(directory,0o700);
      }
    }
    process.setgroups([]);process.setgid(1000);process.setuid(1000);
  }
  await import('../backend/src/server.js');
}catch(e){console.error('No se pudo iniciar Roman Club:',e.message);process.exit(1);}
