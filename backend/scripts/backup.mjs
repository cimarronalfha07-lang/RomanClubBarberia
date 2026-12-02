import path from 'node:path';
import {mkdir,writeFile,unlink,stat} from 'node:fs/promises';
import {pool} from '../src/config/db.js';
import {uploadsPath,whatsappPath} from '../src/config/almacenamiento.js';
import {backend,base,keyFile,workDir,removeWork,getKey,copyTree,fileList,run,dumpBinary,clientConfig,encrypt,sha,dumpRows,transporteCliente} from './backup-lib.mjs';
import {codigoRespaldo} from '../src/utils/diagnostico-respaldo.js';
let work,stage='conexión MySQL';
try {
 const database=process.env.DB_NAME;if(!/^[a-zA-Z0-9_]+$/.test(database||''))throw new Error('DB_NAME inválido.');
 const [engines]=await pool.query('SELECT DISTINCT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE=?',[database,'BASE TABLE']);
 if(engines.some(t=>t.ENGINE!=='InnoDB'))throw new Error('Se requiere revisar el respaldo de tablas que no sean InnoDB.');
 const key=await getKey();work=await workDir();const content=path.join(work,'content');await mkdir(content);
 const config=await clientConfig(work),sql=path.join(content,'database.sql');
 stage='exportación MySQL';
 try {await run(dumpBinary(),['--defaults-extra-file='+config,...transporteCliente(dumpBinary()),'--single-transaction','--skip-lock-tables','--skip-add-locks','--skip-add-drop-table','--skip-extended-insert','--complete-insert','--hex-blob','--skip-comments','--no-tablespaces','--default-character-set=utf8mb4','--result-file='+sql,database]);}finally{await unlink(config).catch(()=>{});}
 stage='archivos y cifrado';await copyTree(uploadsPath,path.join(content,'uploads'));
 await copyTree(whatsappPath,path.join(content,'whatsapp'));
 await mkdir(path.join(content,'configuration'));await copyTree(path.join(backend,'.env'),path.join(content,'configuration/backend.env'));
 const manifest={version:1,createdAt:new Date().toISOString(),database,rows:await dumpRows(sql),files:await fileList(content)};
 await writeFile(path.join(content,'manifest.json'),JSON.stringify(manifest,null,2),{mode:0o600});
 const tar=path.join(work,'content.tar.gz');await run('tar',['-czf',tar,'-C',content,'.']);
 const filename='roman-club-'+new Date().toISOString().replace(/[:.]/g,'-')+'.rcbackup',output=path.join(base,filename);
 await encrypt(tar,output,key);await writeFile(output+'.sha256',await sha(output)+'  '+filename+'\n',{mode:0o600});
 console.log(JSON.stringify({ok:true,archivo:output,bytes:(await stat(output)).size,tablas:Object.keys(manifest.rows).length,claveRecuperacion:process.env.BACKUP_ENCRYPTION_KEY?'BACKUP_ENCRYPTION_KEY':keyFile}));
 console.log('Guarda la clave de recuperación por separado del respaldo. La clave no se muestra.');
} catch(e){console.error(JSON.stringify({backupFailure:true,stage,code:codigoRespaldo(e)}));process.exitCode=1;}
finally{if(work)await removeWork(work);await pool.end();}
