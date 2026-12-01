import { pool } from "./db.js";

export async function prepararSeguridad() {
  const [columns] = await pool.query("SHOW COLUMNS FROM usuarios");
  if (!columns.some((c) => c.Field === "auth_version"))
    await pool.query(
      "ALTER TABLE usuarios ADD COLUMN auth_version INT UNSIGNED NOT NULL DEFAULT 0",
    );
  if (!columns.some((c) => c.Field === "email_verified_at"))
    await pool.query(
      "ALTER TABLE usuarios ADD COLUMN email_verified_at DATETIME NULL",
    );
  await pool.query(`CREATE TABLE IF NOT EXISTS auth_codigos (
    id_usuario INT NOT NULL, proposito VARCHAR(16) NOT NULL, challenge_id CHAR(36) NOT NULL,
    codigo_hash CHAR(64) NULL, expira BIGINT NOT NULL, intentos INT NOT NULL DEFAULT 0,
    enviado BIGINT NOT NULL, email VARCHAR(254) NOT NULL,
    grant_hash CHAR(64) NULL, grant_expira BIGINT NULL,
    PRIMARY KEY (id_usuario, proposito)
  ) ENGINE=InnoDB`);
  await pool.query(`CREATE TABLE IF NOT EXISTS auth_limites (
    clave CHAR(64) PRIMARY KEY, intentos INT NOT NULL, expira BIGINT NOT NULL
  ) ENGINE=InnoDB`);
  await pool.query(`CREATE TABLE IF NOT EXISTS auth_sesiones (
    id CHAR(36) PRIMARY KEY, id_usuario INT NOT NULL, auth_version INT UNSIGNED NOT NULL,
    token_hash CHAR(64) NOT NULL, anterior_hash CHAR(64) NULL, anterior_hasta BIGINT NULL,
    creada BIGINT NOT NULL, rotada BIGINT NOT NULL, ultima_actividad BIGINT NOT NULL,
    expira BIGINT NOT NULL, inactiva_hasta BIGINT NOT NULL, revocada BIGINT NULL,
    INDEX auth_sesiones_usuario (id_usuario), INDEX auth_sesiones_expira (expira)
  ) ENGINE=InnoDB`);
  const [sesionColumnas] = await pool.query("SHOW COLUMNS FROM auth_sesiones");
  // Retire the legacy exception and invalidate every session issued through it.
  if (sesionColumnas.some((c) => c.Field === "acceso_inicial")) {
    await pool.query("DELETE FROM auth_sesiones WHERE acceso_inicial=1");
    await pool.query("ALTER TABLE auth_sesiones DROP COLUMN acceso_inicial");
  }
  await pool.query("DELETE FROM auth_codigos WHERE proposito NOT IN ('LOGIN','RESET')");
  await pool.query("DELETE FROM auth_sesiones WHERE expira < ?", [
    Date.now() - 24 * 60 * 60_000,
  ]);
  await pool.query("DELETE FROM auth_codigos WHERE expira < ?", [
    Date.now() - 24 * 60 * 60_000,
  ]);
  await pool.query("DELETE FROM auth_limites WHERE expira < ?", [
    Date.now() - 60_000,
  ]);
}
