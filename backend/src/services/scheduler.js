import { procesarNotificaciones } from './notificaciones-citas.service.js';
import { pool } from '../config/db.js';
import { enviarWhatsapp } from './whatsapp.service.js';
import { crearLimpiadorMensajes } from './whatsapp-limpieza.service.js';
import { msgConfirmacion, msgRecordatorio } from './mensajes.js';
import {
  crearProcesadorRecordatorios,
  fechaUtcSql,
  inicioCita,
  VENTANA_MS,
} from './recordatorios.service.js';

const SELECT_CITA = `SELECT c.*, u.nombre AS profesional,
 (SELECT GROUP_CONCAT(s.nombre SEPARATOR ' + ') FROM cita_servicios cs JOIN servicios s ON s.id_servicio=cs.id_servicio WHERE cs.id_cita=c.id_cita) AS servicios
 FROM citas c JOIN usuarios u ON u.id_usuario=c.id_empleado`;
const limpiarMensajes = crearLimpiadorMensajes(pool);
export const repoRecordatorios = {
  async omitirVencidos(ahora) {
    await limpiarMensajes(ahora);
    await pool.query(
      `UPDATE cita_recordatorios r JOIN citas c ON c.id_cita=r.id_cita
   SET r.estado='OMITIDO' WHERE r.estado IN ('PENDIENTE','ENVIANDO')
   AND (r.programado_utc<=? OR c.estado<>'PENDIENTE')`,
      [fechaUtcSql(ahora - VENTANA_MS)]
    );
    await pool.query(
      `UPDATE cita_recordatorios SET estado='PENDIENTE' WHERE estado='ENVIANDO' AND reservado_utc<?`,
      [fechaUtcSql(ahora - 30_000)]
    );
  },
  async pendientes(ahora) {
    const [rows] = await pool.query(
      `SELECT r.id_recordatorio,r.minutos,r.programado_utc, c.id_cita,c.id_empleado,c.nombre_cliente,c.telefono_cliente,c.fecha,c.hora_inicio,u.nombre AS profesional,
   (SELECT GROUP_CONCAT(s.nombre SEPARATOR ' + ') FROM cita_servicios cs JOIN servicios s ON s.id_servicio=cs.id_servicio WHERE cs.id_cita=c.id_cita) AS servicios
   FROM cita_recordatorios r JOIN citas c ON c.id_cita=r.id_cita JOIN usuarios u ON u.id_usuario=c.id_empleado
   WHERE r.estado='PENDIENTE' AND c.estado='PENDIENTE' AND u.estado='ACTIVO'
   AND r.programado_utc>? AND r.programado_utc<=? ORDER BY r.programado_utc,r.id_recordatorio`,
      [fechaUtcSql(ahora - VENTANA_MS), fechaUtcSql(ahora)]
    );
    return rows.map((r) => ({
      ...r,
      programado: Date.parse(String(r.programado_utc).replace(' ', 'T') + 'Z'),
    }));
  },
  async reservar(aviso, ahora) {
    const [r] = await pool.query(
      "UPDATE cita_recordatorios SET estado='ENVIANDO',reservado_utc=? WHERE id_recordatorio=? AND estado='PENDIENTE'",
      [fechaUtcSql(ahora), aviso.id_recordatorio]
    );
    return r.affectedRows === 1;
  },
  async valido(aviso) {
    const [[r]] = await pool.query(
      `SELECT r.id_recordatorio FROM cita_recordatorios r JOIN citas c ON c.id_cita=r.id_cita JOIN usuarios u ON u.id_usuario=c.id_empleado
   WHERE r.id_recordatorio=? AND r.estado='ENVIANDO' AND c.estado='PENDIENTE' AND u.estado='ACTIVO'
   AND c.id_empleado=? AND c.fecha=? AND c.hora_inicio=? AND c.telefono_cliente=?`,
      [
        aviso.id_recordatorio,
        aviso.id_empleado,
        aviso.fecha,
        aviso.hora_inicio,
        aviso.telefono_cliente,
      ]
    );
    return !!r;
  },
  async terminar(aviso, estado, error = null) {
    await pool.query(
      `UPDATE cita_recordatorios SET estado=?,ultimo_error=?,enviado_utc=IF(?='ENVIADO',UTC_TIMESTAMP(3),NULL)
   WHERE id_recordatorio=? AND estado='ENVIANDO'`,
      [estado, error, estado, aviso.id_recordatorio]
    );
    if (estado === 'ENVIADO')
      console.log(
        `Recordatorio ${aviso.minutos} min: cita ${aviso.id_cita}, usuario ${aviso.id_empleado}, aceptado por WhatsApp.`
      );
  },
};
const procesarRecordatorios = crearProcesadorRecordatorios({
  repo: repoRecordatorios,
  enviar: enviarWhatsapp,
  crearTexto: (r) =>
    msgRecordatorio({
      nombre: r.nombre_cliente,
      hora: r.hora_inicio,
      servicios: r.servicios,
      profesional: r.profesional,
      minutos: r.minutos,
    }),
});
let confirmando = false;
async function confirmarPendientes() {
  if (confirmando) return;
  confirmando = true;
  try {
    const [rows] = await pool.query(
      `${SELECT_CITA} WHERE c.estado='PENDIENTE' AND u.estado='ACTIVO' AND c.confirmacion_enviada=0 AND NOT EXISTS (SELECT 1 FROM cita_notificaciones n WHERE n.id_cita=c.id_cita) AND c.fecha_creacion<NOW()-INTERVAL 2 MINUTE AND c.fecha>=DATE(CONVERT_TZ(UTC_TIMESTAMP(),'+00:00','-05:00'))`
    );
    await Promise.allSettled(
      rows.map(async (c) => {
        const vence = inicioCita(c);
        if (Date.now() >= vence) return;
        const vigente = async () => {
          const [[r]] = await pool.query(
            "SELECT id_cita FROM citas WHERE id_cita=? AND estado='PENDIENTE' AND fecha=? AND hora_inicio=? AND confirmacion_enviada=0 AND NOT EXISTS (SELECT 1 FROM cita_notificaciones n WHERE n.id_cita=citas.id_cita)",
            [c.id_cita, c.fecha, c.hora_inicio]
          );
          return !!r;
        };
        const ok = await enviarWhatsapp(
          c.id_empleado,
          c.telefono_cliente,
          msgConfirmacion({
            nombre: c.nombre_cliente,
            fecha: c.fecha,
            hora: c.hora_inicio,
            servicios: c.servicios,
            profesional: c.profesional,
          }),
          { vence, vigente }
        );
        if (ok)
          await pool.query(
            'UPDATE citas SET confirmacion_enviada=1 WHERE id_cita=? AND fecha=? AND hora_inicio=?',
            [c.id_cita, c.fecha, c.hora_inicio]
          );
      })
    );
  } catch (e) {
    console.error('Confirmaciones pendientes:', e.message);
  } finally {
    confirmando = false;
  }
}
export function iniciarScheduler() {
  const tick = () => {
    void procesarRecordatorios().catch((e) =>
      console.error('Recordatorios:', e.message)
    );
    void confirmarPendientes();
    void procesarNotificaciones().catch((e) =>
      console.error('Notificaciones de cambios:', e.message)
    );
  };
  tick();
  const timer = setInterval(tick, 10_000);
  console.log(
    'Recordatorios por usuario: 1 hora y 25 minutos, revisión cada 10 segundos.'
  );
  return () => clearInterval(timer);
}
