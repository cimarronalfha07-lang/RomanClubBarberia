import { pool } from '../config/db.js';
import { enviarWhatsapp } from './whatsapp.service.js';
import { msgCambioCita } from './mensajes.js';
import { fechaUtcSql, inicioCita } from './recordatorios.service.js';

export async function registrarCambioCita(
  conn,
  id,
  cita,
  tipo,
  anterior,
  profesional,
  servicios,
  ahora = Date.now()
) {
  await conn.query(
    "UPDATE cita_notificaciones SET estado='OMITIDO' WHERE id_cita=? AND estado IN ('PENDIENTE','ENVIANDO')",
    [id]
  );
  const vence = tipo === 'CANCELADA' ? ahora + 24 * 3600000 : inicioCita(cita);
  const mensaje = msgCambioCita({
    tipo,
    nombre: cita.nombre_cliente,
    fecha: cita.fecha,
    hora: cita.hora_inicio,
    fechaAnterior: anterior.fecha,
    horaAnterior: anterior.hora_inicio,
    profesional,
    servicios,
  });
  await conn.query(
    `INSERT INTO cita_notificaciones (id_cita,id_empleado,tipo,telefono,mensaje,creado_utc,vence_utc) VALUES (?,?,?,?,?,?,?)`,
    [
      id,
      cita.id_empleado,
      tipo,
      cita.telefono_cliente,
      mensaje,
      fechaUtcSql(ahora),
      fechaUtcSql(vence),
    ]
  );
}
export const repoNotificaciones = {
  async pendientes(ahora) {
    await pool.query(
      "UPDATE cita_notificaciones SET estado='OMITIDO' WHERE estado IN ('PENDIENTE','ENVIANDO') AND vence_utc<=?",
      [fechaUtcSql(ahora)]
    );
    await pool.query(
      "UPDATE cita_notificaciones SET estado='PENDIENTE' WHERE estado='ENVIANDO' AND reservado_utc<?",
      [fechaUtcSql(ahora - 30_000)]
    );
    const [rows] = await pool.query(
      "SELECT n.* FROM cita_notificaciones n JOIN usuarios u ON u.id_usuario=n.id_empleado WHERE n.estado='PENDIENTE' AND u.estado='ACTIVO' AND n.vence_utc>? ORDER BY n.id_notificacion",
      [fechaUtcSql(ahora)]
    );
    return rows.map((n) => ({
      ...n,
      vence: Date.parse(String(n.vence_utc).replace(' ', 'T') + 'Z'),
    }));
  },
  async reservar(n, ahora) {
    const [r] = await pool.query(
      "UPDATE cita_notificaciones SET estado='ENVIANDO',reservado_utc=? WHERE id_notificacion=? AND estado='PENDIENTE'",
      [fechaUtcSql(ahora), n.id_notificacion]
    );
    return r.affectedRows === 1;
  },
  async valido(n) {
    const [[row]] = await pool.query(
      `SELECT n.id_notificacion FROM cita_notificaciones n JOIN citas c ON c.id_cita=n.id_cita JOIN usuarios u ON u.id_usuario=n.id_empleado
    WHERE n.id_notificacion=? AND n.estado='ENVIANDO' AND c.id_empleado=n.id_empleado AND u.estado='ACTIVO'
    AND ((n.tipo='CANCELADA' AND c.estado='CANCELADA') OR (n.tipo IN ('ACTUALIZADA','REAGENDADA') AND c.estado='PENDIENTE'))`,
      [n.id_notificacion]
    );
    return !!row;
  },
  async terminar(n, estado, error = null) {
    await pool.query(
      "UPDATE cita_notificaciones SET estado=?,ultimo_error=?,enviado_utc=IF(?='ENVIADO',UTC_TIMESTAMP(3),NULL) WHERE id_notificacion=? AND estado='ENVIANDO'",
      [estado, error, estado, n.id_notificacion]
    );
  },
};
export function crearProcesadorNotificaciones({
  repo,
  enviar,
  ahora = Date.now,
}) {
  let ejecutando = false;
  return async () => {
    if (ejecutando) return;
    ejecutando = true;
    try {
      const avisos = await repo.pendientes(ahora());
      await Promise.allSettled(
        avisos.map(async (n) => {
          if (!(await repo.reservar(n, ahora()))) return;
          const vigente = async () =>
            ahora() < n.vence && (await repo.valido(n));
          try {
            if (!(await vigente())) {
              await repo.terminar(n, 'OMITIDO');
              return;
            }
            const ok = await enviar(n.id_empleado, n.telefono, n.mensaje, {
              vence: n.vence,
              vigente,
            });
            await repo.terminar(
              n,
              ok ? 'ENVIADO' : (await vigente()) ? 'PENDIENTE' : 'OMITIDO',
              ok ? null : 'WhatsApp no disponible. Se reintentará.'
            );
          } catch (e) {
            await repo.terminar(
              n,
              ahora() < n.vence ? 'PENDIENTE' : 'OMITIDO',
              e.message
            );
          }
        })
      );
    } finally {
      ejecutando = false;
    }
  };
}
export const procesarNotificaciones = crearProcesadorNotificaciones({
  repo: repoNotificaciones,
  enviar: enviarWhatsapp,
});
