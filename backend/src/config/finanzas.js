import { prepararMetodosPago } from './metodos-pago.js';
import {prepararPropietarios} from './propietarios.js';
import { pool } from './db.js';

// Additive and repeatable: existing stock and service payments are retained.
export async function prepararFinanzas() {
  await pool.query(`CREATE TABLE IF NOT EXISTS negocio_cobros_directos (
    clave VARCHAR(100) PRIMARY KEY, id_usuario INT NOT NULL,
    fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  const [cols] = await pool.query('SHOW COLUMNS FROM inventario_productos');
  if (!cols.some((c) => c.Field === 'destino'))
    await pool.query(
      "ALTER TABLE inventario_productos ADD destino ENUM('VENTA','CONSUMO','AMBOS','HERRAMIENTA') NOT NULL DEFAULT 'AMBOS'",
    );
  if (!cols.some((c) => c.Field === 'unidades_paquete'))
    await pool.query(
      "ALTER TABLE inventario_productos ADD unidades_paquete DECIMAL(10,2) NOT NULL DEFAULT 1, ADD presentacion_compra VARCHAR(30) NOT NULL DEFAULT 'paquete'",
    );
  await pool.query(`CREATE TABLE IF NOT EXISTS negocio_operaciones (
    id INT AUTO_INCREMENT PRIMARY KEY, clave VARCHAR(100) NOT NULL UNIQUE,
    tipo ENUM('VENTA','COMPRA','CONSUMO','AJUSTE','GASTO') NOT NULL,
    id_usuario INT NOT NULL, id_cita INT NULL, concepto VARCHAR(200) NOT NULL,
    total DECIMAL(14,2) NOT NULL DEFAULT 0, costo DECIMAL(14,2) NOT NULL DEFAULT 0,
    detalle JSON NOT NULL, fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    anulada TINYINT NOT NULL DEFAULT 0, motivo_anulacion VARCHAR(200),
    recurrente_id INT NULL, periodo CHAR(7) NULL,
    INDEX idx_gasto_periodo (recurrente_id,periodo), INDEX idx_negocio_fecha(fecha)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS negocio_pagos (
    id INT AUTO_INCREMENT PRIMARY KEY, id_operacion INT NOT NULL, clave VARCHAR(100) NOT NULL UNIQUE,
    valor DECIMAL(14,2) NOT NULL, metodo VARCHAR(20) NOT NULL,
    fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_operacion) REFERENCES negocio_operaciones(id), INDEX idx_pago_fecha(fecha)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS negocio_gastos_fijos (
    id INT AUTO_INCREMENT PRIMARY KEY, concepto VARCHAR(200) NOT NULL,
    valor DECIMAL(14,2) NOT NULL, dia TINYINT NOT NULL, inicio CHAR(7) NOT NULL,
    activo TINYINT NOT NULL DEFAULT 1
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS negocio_comisiones (
    id_usuario INT PRIMARY KEY, porcentaje DECIMAL(5,2) NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  const [sr] = await pool.query('SHOW COLUMNS FROM servicios_realizados');
  if (!sr.some((c) => c.Field === 'comision'))
    await pool.query(
      'ALTER TABLE servicios_realizados ADD comision DECIMAL(12,2) NULL',
    );
  await pool.query(`CREATE TABLE IF NOT EXISTS negocio_cierres (
    fecha DATE PRIMARY KEY, apertura DECIMAL(14,2) NOT NULL, esperado DECIMAL(14,2) NOT NULL,
    contado DECIMAL(14,2) NOT NULL, id_usuario INT NOT NULL, nota VARCHAR(200),
    actualizado TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  const [ops] = await pool.query('SHOW COLUMNS FROM negocio_operaciones');
  if (!ops.some((c) => c.Field === 'anulada_por'))
    await pool.query(
      'ALTER TABLE negocio_operaciones ADD anulada_por INT NULL, ADD anulada_fecha TIMESTAMP NULL DEFAULT NULL',
    );
  if (!ops.some((c) => c.Field === 'clase_gasto'))
    await pool.query(
      "ALTER TABLE negocio_operaciones ADD clase_gasto VARCHAR(20) NOT NULL DEFAULT 'GENERAL', ADD beneficiario INT NULL",
    );
  const [indices] = await pool.query('SHOW INDEX FROM negocio_operaciones');
  if (indices.some((i) => i.Key_name === 'uq_gasto_periodo'))
    await pool.query(
      'ALTER TABLE negocio_operaciones DROP INDEX uq_gasto_periodo, ADD INDEX idx_gasto_periodo (recurrente_id,periodo)',
    );
  const [fijos] = await pool.query('SHOW COLUMNS FROM negocio_gastos_fijos');
  if (!fijos.some((c) => c.Field === 'fin'))
    await pool.query('ALTER TABLE negocio_gastos_fijos ADD fin CHAR(7) NULL');
  if (!sr.some(c => c.Field === 'comision_porcentaje'))
    await pool.query('ALTER TABLE servicios_realizados ADD comision_porcentaje DECIMAL(10,6) NULL');
  await pool.query(`CREATE TABLE IF NOT EXISTS negocio_cobro_correcciones (
    clave VARCHAR(100) PRIMARY KEY, id_cita INT NOT NULL, id_usuario INT NOT NULL,
    motivo VARCHAR(200) NOT NULL, anterior JSON NOT NULL, posterior JSON NOT NULL,
    fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_correccion_cita(id_cita)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await prepararMetodosPago();
  await prepararPropietarios();
}
