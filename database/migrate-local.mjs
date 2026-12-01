// Run from backend: node ../database/migrate-local.mjs
import { pool } from '../backend/src/config/db.js';
import fs from 'node:fs/promises';
import path from 'node:path';
const tables = [
  'usuarios',
  'empleados_perfiles',
  'empleado_servicios',
  'servicios',
  'galeria',
  'inventario_productos',
  'citas',
  'clientes',
];
try {
  const snapshot = {};
  for (const table of tables) {
    const [rows] = await pool.query('SELECT * FROM ' + table);
    snapshot[table] = rows;
  }
  const backup = path.resolve(
    '.local-backups',
    `antes-ajustes-${Date.now()}.json`
  );
  await fs.mkdir(path.dirname(backup), { recursive: true });
  await fs.writeFile(backup, JSON.stringify(snapshot, null, 2));
  console.log('Respaldo local:', backup);
  for (const [table, values] of [
    ['servicios', ['BARBERIA', 'MANICURISMO', 'OTRO']],
    [
      'galeria',
      ['CORTES', 'BARBA', 'MANICURISMO', 'LOCAL', 'DESTACADOS', 'OTRO'],
    ],
    [
      'inventario_productos',
      ['BARBERIA', 'MANICURISMO', 'LIMPIEZA', 'HERRAMIENTA', 'VENTA', 'OTRO'],
    ],
  ]) {
    const enums = (xs) => xs.map((x) => pool.escape(x)).join(',');
    const [[column]] = await pool.query(
      'SHOW COLUMNS FROM ' + table + " LIKE 'categoria'"
    );
    const oldValues = [...column.Type.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    await pool.query(
      `ALTER TABLE ${table} MODIFY categoria ENUM(${enums([...new Set([...oldValues, ...values])])}) NOT NULL DEFAULT '${values[0]}'`
    );
    await pool.query(
      `UPDATE ${table} SET categoria='MANICURISMO' WHERE categoria='UÑAS'`
    );
    await pool.query(
      `ALTER TABLE ${table} MODIFY categoria ENUM(${enums(values)}) NOT NULL DEFAULT '${table === 'servicios' ? 'BARBERIA' : 'OTRO'}'`
    );
  }
  await pool.query(`CREATE TABLE IF NOT EXISTS configuracion_sitio (
 id_config INT AUTO_INCREMENT PRIMARY KEY, clave VARCHAR(80) NOT NULL UNIQUE, valor TEXT DEFAULT NULL,
 tipo ENUM('TEXTO','TEXTO_LARGO','URL','IMAGEN','COLOR','TELEFONO','EMAIL') NOT NULL DEFAULT 'TEXTO',
 fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  console.log('Migración completada sin eliminar tablas ni registros.');
} finally {
  await pool.end();
}
