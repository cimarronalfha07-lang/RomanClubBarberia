export async function auditar(conn,usuario,accion,referencia,anterior,posterior){
 await conn.query('INSERT INTO negocio_auditoria(id_usuario,accion,referencia,anterior,posterior) VALUES (?,?,?,?,?)',[usuario,accion,String(referencia),JSON.stringify(anterior??null),JSON.stringify(posterior??null)]);
}
