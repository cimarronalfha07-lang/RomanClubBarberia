import { pool } from './db.js';

export async function prepararAlertas(conn = pool) {
  await conn.query(`CREATE TABLE IF NOT EXISTS alertas_panel (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL, clave VARCHAR(190) NOT NULL, activa_clave VARCHAR(160) NULL,
    categoria ENUM('CITAS','PRODUCTOS','WHATSAPP','GASTOS','SISTEMA') NOT NULL,
    tipo VARCHAR(40) NOT NULL, prioridad ENUM('INFO','AVISO','CRITICA') NOT NULL DEFAULT 'INFO',
    titulo VARCHAR(160) NOT NULL, mensaje VARCHAR(700) NOT NULL, url VARCHAR(255) NOT NULL,
    solo_admin TINYINT NOT NULL DEFAULT 0, origen_tipo VARCHAR(20) NULL, origen_id INT NULL,
    creada_utc DATETIME(3) NOT NULL, leida_utc DATETIME(3) NULL,
    resuelta_utc DATETIME(3) NULL, caduca_utc DATETIME(3) NULL,
    UNIQUE KEY uq_alerta_evento (id_usuario,clave), UNIQUE KEY uq_alerta_activa (id_usuario,activa_clave),
    INDEX idx_alertas_bandeja (id_usuario,leida_utc,creada_utc),
    INDEX idx_alertas_origen (origen_tipo,origen_id), INDEX idx_alertas_retencion (creada_utc),
    CONSTRAINT fk_alerta_destinatario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await conn.query(`CREATE TABLE IF NOT EXISTS alertas_whatsapp_estado (
    id_usuario INT PRIMARY KEY, vinculado TINYINT NOT NULL DEFAULT 0,
    conectado TINYINT NOT NULL DEFAULT 0, caida_utc DATETIME(3) NULL,
    CONSTRAINT fk_alerta_whatsapp_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}
