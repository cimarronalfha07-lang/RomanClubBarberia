// Run from the backend directory: node ../database/migrate-finanzas.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { pool } from '../backend/src/config/db.js';
import { prepararFinanzas } from '../backend/src/config/finanzas.js';
try {
  const [productos]=await pool.query('SELECT * FROM inventario_productos');
  const [movimientos]=await pool.query('SELECT * FROM inventario_movimientos');
  const [servicios]=await pool.query('SELECT * FROM servicios_realizados');
  await mkdir('.local-backups',{recursive:true});
  const path=`.local-backups/antes-finanzas-${Date.now()}.json`;
  await writeFile(path,JSON.stringify({productos,movimientos,servicios},null,2));
  await prepararFinanzas();
  console.log(`Finanzas preparadas sin eliminar datos. Respaldo: ${path}`);
} finally {await pool.end();}
