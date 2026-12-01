import 'dotenv/config';
import bcrypt from 'bcrypt';
import {pool} from '../src/config/db.js';
import {normalizarEmail,validarPassword} from '../src/utils/credenciales.js';

// One-time bootstrap for an EMPTY database, never an alternative login path.
let conn;
try{
  const email=normalizarEmail(process.env.ADMIN_EMAIL),nombre=process.env.ADMIN_NOMBRE?.trim();
  validarPassword(process.env.ADMIN_PASSWORD);
  if(!nombre || nombre.length>120)throw new Error('Configura ADMIN_NOMBRE (hasta 120 caracteres).');
  const hash=await bcrypt.hash(process.env.ADMIN_PASSWORD,12);
  conn=await pool.getConnection();await conn.beginTransaction();
  const [usuarios]=await conn.query('SELECT id_usuario FROM usuarios LIMIT 1 FOR UPDATE');
  if(usuarios.length)throw new Error('La base ya tiene usuarios. Crea empleados desde el panel; no se agregó ninguna cuenta.');
  const [u]=await conn.query("INSERT INTO usuarios(nombre,email,password_hash,rol) VALUES (?,?,?,'ADMIN')",[nombre,email,hash]);
  await conn.query('INSERT INTO empleados_perfiles(id_usuario) VALUES (?)',[u.insertId]);
  await conn.commit();
  console.log('Administrador creado. El primer acceso requiere contraseña y código al correo.');
}catch(e){
  await conn?.rollback();
  console.error(e.isOperational || !e.code?e.message:'No se pudo crear el administrador. Revisa el esquema y la conexión.');
  process.exitCode=1;
}finally{delete process.env.ADMIN_PASSWORD;conn?.release();await pool.end();}
