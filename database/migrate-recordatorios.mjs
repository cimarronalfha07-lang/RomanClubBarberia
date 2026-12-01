// Run from backend: node ../database/migrate-recordatorios.mjs
import { pool } from '../backend/src/config/db.js';
import { prepararNotificaciones } from '../backend/src/config/notificaciones.js';
try {
  await prepararNotificaciones();
  console.log(
    'Recordatorios de 60 y 25 minutos preparados, sin reenvíos atrasados.'
  );
} finally {
  await pool.end();
}
