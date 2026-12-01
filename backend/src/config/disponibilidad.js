import { pool } from './db.js';

export async function prepararDisponibilidad() {
  const [columnas] = await pool.query('SHOW COLUMNS FROM empleados_perfiles');
  if (!columnas.some(c => c.Field === 'dias_atencion'))
    await pool.query("ALTER TABLE empleados_perfiles ADD dias_atencion VARCHAR(30) NOT NULL DEFAULT '[1,2,3,4,5,6]'");
}
