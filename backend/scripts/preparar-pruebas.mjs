import 'dotenv/config';
import {readFile} from 'node:fs/promises';
import {pool} from '../src/config/db.js';
import {prepararDisponibilidad} from '../src/config/disponibilidad.js';
import {prepararSeguridad} from '../src/config/seguridad.js';
import {prepararNotificaciones} from '../src/config/notificaciones.js';
import {prepararFinanzas} from '../src/config/finanzas.js';
import {prepararAlertas} from '../src/config/alertas.js';

try{
  if(process.env.NODE_ENV!=='test' || !/^roman_club_ci_[a-z0-9_]+$/.test(process.env.DB_NAME || ''))
    throw new Error('Solo se permite crear un esquema de pruebas roman_club_ci_* con NODE_ENV=test.');
  const [tablas]=await pool.query('SHOW TABLES');
  if(tablas.length)throw new Error('La base de pruebas debe estar vacía. No se borró ninguna tabla.');
  const source=await readFile(new URL('../../database/schema.sql',import.meta.url),'utf8');
  const statements=source.match(/^CREATE TABLE[\s\S]*?;/gm);
  if(!statements?.length)throw new Error('No se encontraron tablas de referencia.');
  for(const sql of statements)await pool.query(sql);
  await prepararDisponibilidad();await prepararSeguridad();await prepararNotificaciones();await prepararFinanzas();await prepararAlertas();
  console.log('Esquema de pruebas preparado sin datos del negocio, seeds ni cuentas.');
}catch(e){console.error(e.code || e.message);process.exitCode=1;}
finally{await pool.end();}
