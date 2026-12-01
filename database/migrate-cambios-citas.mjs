// Run from backend: node ../database/migrate-cambios-citas.mjs
import { pool } from '../backend/src/config/db.js';
import { prepararNotificaciones } from '../backend/src/config/notificaciones.js';
import fs from 'node:fs/promises';
try {
  const [servicios] = await pool.query('SELECT * FROM servicios');
  await fs.mkdir('.local-backups', { recursive: true });
  await fs.writeFile(
    `.local-backups/servicios-antes-${Date.now()}.json`,
    JSON.stringify(servicios, null, 2)
  );
  await pool.query('UPDATE servicios SET activo=1 WHERE activo<>1');
  await prepararNotificaciones();
  console.log('Catálogo y notificaciones de cambios preparados.');
} finally {
  await pool.end();
}
