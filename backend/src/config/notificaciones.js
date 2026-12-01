import { pool } from './db.js';
import {
  planRecordatorios,
  fechaUtcSql,
} from '../services/recordatorios.service.js';

export async function prepararNotificaciones(conn = pool) {
  await conn.query(`CREATE TABLE IF NOT EXISTS cita_recordatorios (
  id_recordatorio BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_cita INT NOT NULL,
  minutos SMALLINT UNSIGNED NOT NULL,
  programado_utc DATETIME(3) NOT NULL,
  estado ENUM('PENDIENTE','ENVIANDO','ENVIADO','OMITIDO') NOT NULL DEFAULT 'PENDIENTE',
  reservado_utc DATETIME(3) DEFAULT NULL,
  enviado_utc DATETIME(3) DEFAULT NULL,
  ultimo_error TEXT DEFAULT NULL,
  UNIQUE KEY uq_cita_aviso (id_cita,minutos),
  INDEX idx_recordatorios_pendientes (estado,programado_utc),
  CONSTRAINT fk_recordatorio_cita FOREIGN KEY (id_cita) REFERENCES citas(id_cita) ON DELETE CASCADE
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await conn.query(`CREATE TABLE IF NOT EXISTS whatsapp_mensajes (
  id_usuario INT NOT NULL,
  id_mensaje VARCHAR(128) NOT NULL,
  contenido LONGBLOB NOT NULL,
  vence_utc DATETIME(3) NOT NULL,
  PRIMARY KEY (id_usuario,id_mensaje),
  INDEX idx_mensajes_vencimiento (vence_utc),
  CONSTRAINT fk_mensaje_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await conn.query(`CREATE TABLE IF NOT EXISTS cita_notificaciones (
    id_notificacion BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_cita INT NOT NULL,
    id_empleado INT NOT NULL,
    tipo ENUM('ACTUALIZADA','REAGENDADA','CANCELADA') NOT NULL,
    telefono VARCHAR(40) NOT NULL,
    mensaje TEXT NOT NULL,
    estado ENUM('PENDIENTE','ENVIANDO','ENVIADO','OMITIDO') NOT NULL DEFAULT 'PENDIENTE',
    creado_utc DATETIME(3) NOT NULL,
    vence_utc DATETIME(3) NOT NULL,
    reservado_utc DATETIME(3) DEFAULT NULL,
    enviado_utc DATETIME(3) DEFAULT NULL,
    ultimo_error TEXT DEFAULT NULL,
    INDEX idx_notificaciones_estado (estado,creado_utc),
    INDEX idx_notificaciones_cita (id_cita),
    CONSTRAINT fk_notificacion_cita FOREIGN KEY (id_cita) REFERENCES citas(id_cita) ON DELETE CASCADE,
    CONSTRAINT fk_notificacion_profesional FOREIGN KEY (id_empleado) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  // Only future reminders are introduced for existing appointments. Never replay old alerts.
  const [citas] =
    await conn.query(`SELECT c.id_cita,c.fecha,c.hora_inicio FROM citas c
  WHERE c.estado='PENDIENTE' AND NOT EXISTS (SELECT 1 FROM cita_recordatorios r WHERE r.id_cita=c.id_cita)`);
  const ahora = Date.now();
  for (const cita of citas) {
    const values = planRecordatorios(cita, ahora).map((r) => [
      cita.id_cita,
      r.minutos,
      fechaUtcSql(r.programado),
      r.estado,
    ]);
    await conn.query(
      'INSERT IGNORE INTO cita_recordatorios (id_cita,minutos,programado_utc,estado) VALUES ?',
      [values]
    );
  }
}
