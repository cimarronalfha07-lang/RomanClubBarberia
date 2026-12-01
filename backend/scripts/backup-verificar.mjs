import mysql from 'mysql2/promise';
import path from 'node:path';
import {createReadStream} from 'node:fs';
import {readFile,unlink,writeFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {base,keyFile,workDir,removeWork,decrypt,unpack,clientConfig,clientBinary,run,dumpRows} from './backup-lib.mjs';
let work,admin,temporary;
try {
 const backup=path.resolve(process.argv[2]||'');if(!process.argv[2])throw new Error('Indica el archivo .rcbackup que quieres comprobar.');
 const key=Buffer.from((await readFile(keyFile,'utf8')).trim(),'hex');if(key.length!==32)throw new Error('Clave inválida.');
 work=await workDir();const tar=path.join(work,'content.tar.gz');await decrypt(backup,tar,key);
 const content=path.join(work,'content'),manifest=await unpack(tar,content),sql=path.join(content,'database.sql');
 const counts=await dumpRows(sql);
 const local=['localhost','127.0.0.1','::1'].includes(process.env.DB_HOST||'localhost');
 if(!local&&!process.env.RESTORE_ADMIN_USER)throw new Error('Configura RESTORE_ADMIN_USER para crear una base aislada en el servidor.');
 const user=process.env.RESTORE_ADMIN_USER||(local?'root':null),password=process.env.RESTORE_ADMIN_PASSWORD||'';
 admin=await mysql.createConnection({host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||3306),user,password});
 temporary='roman_club_restorecheck_'+Date.now()+'_'+randomBytes(3).toString('hex');
 if(!/^roman_club_restorecheck_\d+_[a-f0-9]{6}$/.test(temporary)||temporary===process.env.DB_NAME)throw new Error('Nombre de comprobación inválido.');
 await admin.query('CREATE DATABASE `'+temporary+'` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
 const config=await clientConfig(work,{user,password});
 try{await run(clientBinary(),['--defaults-extra-file='+config,'--default-character-set=utf8mb4',temporary],{stdin:createReadStream(sql)});}finally{await unlink(config).catch(()=>{});}
 for(const [table,count] of Object.entries(counts)){if(!/^[a-zA-Z0-9_]+$/.test(table))throw new Error('Tabla inválida.');const [[r]]=await admin.query('SELECT COUNT(*) AS total FROM `'+temporary+'`.`'+table+'`');if(Number(r.total)!==count)throw new Error('El conteo restaurado no coincide.');}
 const report={ok:true,verifiedAt:new Date().toISOString(),backup:path.basename(backup),tablas:Object.keys(counts).length,registros:Object.values(counts).reduce((a,b)=>a+b,0),archivos:manifest.files.length,baseOriginalIntacta:true};
 await writeFile(path.join(base,'ultima-verificacion.json'),JSON.stringify(report,null,2),{mode:0o600});console.log(JSON.stringify(report));
} catch(e){console.error('Verificación no completada:',e.code||e.message);process.exitCode=1;}
finally{if(admin){if(temporary&&/^roman_club_restorecheck_\d+_[a-f0-9]{6}$/.test(temporary)&&temporary!==process.env.DB_NAME)await admin.query('DROP DATABASE IF EXISTS `'+temporary+'`');await admin.end();}if(work)await removeWork(work);}
