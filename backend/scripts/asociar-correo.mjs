import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { pool } from "../src/config/db.js";
import { prepararSeguridad } from "../src/config/seguridad.js";
import { normalizarEmail } from "../src/utils/credenciales.js";
const prompt = createInterface({
  input: process.stdin,
  output: process.stdout,
});
try {
  await prepararSeguridad();
  const actual = normalizarEmail(
    await prompt.question("Correo actual del administrador: "),
  );
  const nuevo = normalizarEmail(await prompt.question("Nuevo correo real: "));
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[u]] = await conn.query(
      "SELECT id_usuario FROM usuarios WHERE email=? AND rol='ADMIN' AND estado='ACTIVO' FOR UPDATE",
      [actual],
    );
    if (!u)
      throw new Error("No existe un administrador activo con ese correo.");
    await conn.query(
      "UPDATE usuarios SET email=?,email_verified_at=NULL,auth_version=auth_version+1 WHERE id_usuario=?",
      [nuevo, u.id_usuario],
    );
    await conn.query("DELETE FROM auth_codigos WHERE id_usuario=?", [
      u.id_usuario,
    ]);
    await conn.commit();
    console.log(
      "Correo actualizado. Confirma tu correo con el código al iniciar sesión. Tu contraseña actual se conserva.",
    );
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
} catch (e) {
  console.error(
    e.code === "ER_DUP_ENTRY"
      ? "Ese correo ya está asociado a otra cuenta."
      : e.message,
  );
  process.exitCode = 1;
} finally {
  prompt.close();
  await pool.end();
}
