import { pool } from './db.js';

export async function prepararMetodosPago() {
  await pool.query(`CREATE TABLE IF NOT EXISTS negocio_metodos_pago (
    codigo VARCHAR(40) PRIMARY KEY, entidad VARCHAR(100) NOT NULL,
    titular VARCHAR(120) NOT NULL, numero_cuenta VARCHAR(80) NOT NULL,
    activo TINYINT NOT NULL DEFAULT 1,
    creado TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_cuenta (entidad,titular,numero_cuenta)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  for (const [tabla, campo] of [
    ['servicios_realizados', 'metodo_pago'],
    ['negocio_pagos', 'metodo'],
  ]) {
    const [columnas] = await pool.query(`SHOW COLUMNS FROM ${tabla}`);
    const columna = columnas.find((c) => c.Field === campo);
    if (columna.Type.toLowerCase() !== 'varchar(80)')
      await pool.query(
        `ALTER TABLE ${tabla} MODIFY ${campo} VARCHAR(80) NOT NULL DEFAULT 'EFECTIVO'`,
      );
    if (!columnas.some((c) => c.Field === 'metodo_detalle'))
      await pool.query(`ALTER TABLE ${tabla} ADD metodo_detalle JSON NULL`);
  }
}
