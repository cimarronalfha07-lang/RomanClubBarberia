import { fechaUtcSql } from './recordatorios.service.js';

// Retry payloads expire independently of the time window for sending an alert.
// Keep authentication keys and appointment/financial history untouched.
export function crearLimpiadorMensajes(conn) {
  let siguiente = -Infinity;
  let ejecutando = false;
  return async (ahora) => {
    if (ejecutando || ahora < siguiente) return;
    ejecutando = true;
    try {
      const [resultado] = await conn.query(
        'DELETE FROM whatsapp_mensajes WHERE vence_utc<=? ORDER BY vence_utc LIMIT 1000',
        [fechaUtcSql(ahora)],
      );
      // Drain a backlog gradually; normally a single indexed check per hour suffices.
      siguiente = ahora + (resultado.affectedRows === 1000 ? 10_000 : 3_600_000);
    } finally {
      ejecutando = false;
    }
  };
}
