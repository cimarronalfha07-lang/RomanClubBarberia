export async function titularesPrueba(conn,id){
  if(!/^roman_(club_ci_|qa_alertas_)/.test(process.env.DB_NAME || ''))throw new Error('Las pruebas financieras requieren una base aislada.');
  await conn.query("INSERT INTO negocio_propietarios(area,id_usuario) VALUES ('BARBERIA',?),('MANICURISMO',?) ON DUPLICATE KEY UPDATE id_usuario=VALUES(id_usuario)",[id,id]);
}
