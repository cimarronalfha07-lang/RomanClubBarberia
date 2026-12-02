import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createHash} from 'node:crypto';
import {configuracionR2,verificarRemoto} from '../scripts/backup-r2-lib.mjs';
import {respaldoPendiente,iniciarRespaldos} from '../src/services/respaldo.service.js';
import {getKey,encrypt,decrypt,transporteCliente,sqlRestauracion} from '../scripts/backup-lib.mjs';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {codigoRespaldo,diagnosticoRespaldo,codigoExportador} from '../src/utils/diagnostico-respaldo.js';
import {spawnSync} from 'node:child_process';

test('Transporte WireGuard se usa solo desde Railway hacia su DNS privado y cliente MariaDB',()=>{
 const env={RAILWAY_PROJECT_ID:'test',RAILWAY_ENVIRONMENT_ID:'test',DB_HOST:'mysql.railway.internal'};
 assert.deepEqual(transporteCliente('mariadb-dump',env),['--skip-ssl']);
 assert.deepEqual(transporteCliente('/usr/bin/mariadb',env),['--skip-ssl']);
 for(const host of ['reseau.proxy.rlwy.net','mysql.railway.internal.evil.com','127.0.0.1','mysql','MYSQL.railway.internal','railway.internal'])assert.deepEqual(transporteCliente('mariadb-dump',{...env,DB_HOST:host}),[]);
 assert.deepEqual(transporteCliente('mariadb-dump',{...env,RAILWAY_ENVIRONMENT_ID:''}),[]);
 assert.deepEqual(transporteCliente('mysqldump',env),[]);
});

test('R2 restringe endpoint y exige clave de recuperación antes de transmitir datos',()=>{
 const env={BACKUP_R2_ENDPOINT:'https://'+'a'.repeat(32)+'.r2.cloudflarestorage.com',BACKUP_R2_BUCKET:'romanclub-respaldos',BACKUP_R2_ACCESS_KEY_ID:'test-id',BACKUP_R2_SECRET_ACCESS_KEY:'test-secret',BACKUP_ENCRYPTION_KEY:'b'.repeat(64)};
 assert.equal(configuracionR2(env).bucket,'romanclub-respaldos');
 for(const endpoint of ['http://'+ 'a'.repeat(32)+'.r2.cloudflarestorage.com','https://evil.example','https://'+'a'.repeat(32)+'.r2.cloudflarestorage.com/otro'])assert.throws(()=>configuracionR2({...env,BACKUP_R2_ENDPOINT:endpoint}));
 assert.throws(()=>configuracionR2({...env,BACKUP_ENCRYPTION_KEY:''}));
});
test('R2 comprueba bytes recibidos, detecta corrupción y propaga fallo sin confirmar éxito',async()=>{
 const payload=Buffer.from('respaldo cifrado de prueba'),expected=createHash('sha256').update(payload).digest('hex');
 const client={send:async cmd=>{assert.equal(cmd.input.Bucket,'test');assert.equal(cmd.input.Key,'daily/test.rcbackup');return {Body:Readable.from([payload])};}};
 await verificarRemoto(client,'test','daily/test.rcbackup',expected);
 await assert.rejects(verificarRemoto(client,'test','daily/test.rcbackup','0'.repeat(64)),/no coincide/);
 await assert.rejects(verificarRemoto({send:async()=>{throw new Error('fallo de red');}},'test','daily/test.rcbackup',expected),/fallo de red/);
});
test('Agenda de respaldo conserva éxito entre reinicios y solo vence después de 24h',()=>{
 const now=Date.now();assert.equal(respaldoPendiente(null,now),true);
 assert.equal(respaldoPendiente({ok:true,uploadedAt:new Date(now-23*3600000).toISOString()},now),false);
 assert.equal(respaldoPendiente({ok:true,uploadedAt:new Date(now-24*3600000).toISOString()},now),true);
 assert.equal(respaldoPendiente({ok:true,uploadedAt:'invalido'},now),true);
 const before=process.env.BACKUP_R2_ENABLED;delete process.env.BACKUP_R2_ENABLED;iniciarRespaldos()();if(before!==undefined)process.env.BACKUP_R2_ENABLED=before;
});
test('Clave externa permite recuperar bytes y rechaza otra clave',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'roman-backup-test-')),original=process.env.BACKUP_ENCRYPTION_KEY;
 try{
  process.env.BACKUP_ENCRYPTION_KEY='a'.repeat(64);const key=await getKey({crear:false});
  const plain=path.join(dir,'source'),encrypted=path.join(dir,'encrypted'),recovered=path.join(dir,'recovered');
  await writeFile(plain,'datos de prueba');await encrypt(plain,encrypted,key);await decrypt(encrypted,recovered,key);
  assert.equal(await readFile(recovered,'utf8'),'datos de prueba');
  const sql="CREATE TABLE ejemplo (id INT);\nINSERT INTO ejemplo VALUES (1);\n";
  await writeFile(plain,'/*M!999999\\- enable the sandbox mode */\n'+sql);
  let restored='';for await(const chunk of sqlRestauracion(plain))restored+=chunk;
  assert.equal(restored,sql);
  await writeFile(plain,sql);restored='';for await(const chunk of sqlRestauracion(plain))restored+=chunk;assert.equal(restored,sql);
  await assert.rejects(decrypt(encrypted,path.join(dir,'incorrect'),Buffer.alloc(32)));
 }finally{
  if(original===undefined)delete process.env.BACKUP_ENCRYPTION_KEY;else process.env.BACKUP_ENCRYPTION_KEY=original;
  if(path.dirname(dir)!==os.tmpdir()||!path.basename(dir).startsWith('roman-backup-test-'))throw new Error('Ruta temporal inválida.');
  await rm(dir,{recursive:true,force:true});
 }
});
test('Diagnóstico clasifica permisos sin imprimir secretos ni errores sin filtrar',()=>{
 const secret='CLAVE_PRIVADA_DE_PRUEBA';
 assert.equal(codigoRespaldo({name:'AccessDenied',message:secret}),'AccessDenied');
 const text=diagnosticoRespaldo('subida y verificación R2',{name:'AccessDenied',message:secret});
 assert.match(text,/Object Read & Write/);assert.equal(text.includes(secret),false);
 assert.equal(diagnosticoRespaldo(secret,{code:secret,message:secret}).includes(secret),false);
 assert.match(diagnosticoRespaldo('exportación MySQL',{code:'MYSQL_2026'}),/SSL/);
});
test('Exportador reconoce ambos formatos de error sin copiar usuarios, hosts ni secretos',()=>{
 for(const [stderr,code] of [
  ["mariadb-dump: Got error: 2026: TLS/SSL error: private details when trying to connect",'MYSQL_2026'],
  ["mysqldump: Got error: 1045: Access denied for user 'secret-user'",'MYSQL_1045'],
  ["ERROR 1142 (42000): private details",'MYSQL_1142'],
  ["mariadb-dump: Got error: 2000: private details",'MYSQL_2000'],
  ['unexpected private details','BACKUP_FAILED'],
 ]){assert.equal(codigoExportador(stderr),code);const text=diagnosticoRespaldo('exportación MySQL',{code});assert.equal(text.includes('private details'),false);assert.equal(text.includes('secret-user'),false);assert.match(text,new RegExp(code));}
});
test('Proceso de respaldo informa configuración inválida sin conectar a MySQL ni revelar valores',()=>{
 const script=new URL('../scripts/backup-r2.mjs',import.meta.url);
 const result=spawnSync(process.execPath,[script.pathname.replace(/^\/([A-Z]:)/i,'$1')],{env:{...process.env,BACKUP_R2_ENDPOINT:'https://invalid.example/secret'},encoding:'utf8',timeout:10000,windowsHide:true});
 assert.equal(result.status,1);const detail=JSON.parse(result.stderr.trim());
 assert.equal(detail.stage,'configuración');assert.equal(detail.code,'R2_ENDPOINT');assert.equal(result.stderr.includes('invalid.example'),false);
});
