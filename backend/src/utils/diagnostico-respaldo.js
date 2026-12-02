const mensajes={
 R2_ENDPOINT:'Revisa BACKUP_R2_ENDPOINT; debe ser el endpoint S3 de tu cuenta, sin el nombre del bucket.',
 R2_CREDENTIALS:'Faltan el bucket o las credenciales BACKUP_R2.',
 BACKUP_KEY:'BACKUP_ENCRYPTION_KEY debe contener exactamente 64 caracteres hexadecimales.',
 AccessDenied:'R2 rechazó el acceso; revisa Object Read & Write y el bucket autorizado.',
 InvalidAccessKeyId:'R2 no reconoce el Access Key ID.',
 SignatureDoesNotMatch:'Revisa Secret Access Key y endpoint S3.',
 NoSuchBucket:'El bucket no existe en esa cuenta o su nombre es incorrecto.',
 ENOSPC:'El volumen no tiene espacio disponible.',EACCES:'Revisa permisos de escritura del volumen.',
 ENOENT:'No se encuentra un archivo o ejecutable necesario.',
 ECONNREFUSED:'La conexión fue rechazada.',ENOTFOUND:'No se pudo resolver el host.',
 ETIMEDOUT:'La conexión agotó su tiempo.',TimeoutError:'La conexión agotó su tiempo.',
 ER_ACCESS_DENIED_ERROR:'MySQL rechazó las credenciales.',
 MYSQL_1045:'MySQL rechazó las credenciales del exportador.',
 MYSQL_1142:'El usuario MySQL no tiene un permiso necesario para exportar.',
 MYSQL_1227:'La exportación requiere revisar los permisos MySQL.',
 MYSQL_2026:'El cliente de exportación encontró un problema SSL con MySQL.',
 MYSQL_2002:'El exportador no pudo conectar al host y puerto de MySQL.',
 MYSQL_2003:'El exportador no pudo conectar al servidor MySQL.',
 MYSQL_1044:'El usuario del exportador no tiene acceso a esa base de datos.',
 MYSQL_2059:'El cliente de exportación no admite el método de autenticación del servidor.',
 BACKUP_TOOL_MISSING:'No está instalado o no se puede ejecutar el cliente de exportación.',
 BACKUP_BUSY:'Ya hay otro respaldo en ejecución.',
};
const etapas=new Set(['configuración','conexión MySQL','exportación MySQL','archivos y cifrado','crear copia local','subida y verificación R2','confirmación local']);
export function codigoRespaldo(error){
 for(const code of [error?.code,error?.name])if(Object.hasOwn(mensajes,code))return code;
 if(/^MYSQL_\d{3,5}$/.test(error?.code||''))return error.code;
 return 'BACKUP_FAILED';
}
// mysqldump and mariadb-dump use both ERROR 1045 and Got error: 2026: formats.
// Return only a numeric code, never the surrounding text (which can contain secrets).
export function codigoExportador(stderr){
 const match=/(?:\bERROR\s+|\berror:\s*)(\d{3,5})\b/i.exec(stderr||'');
 return match?'MYSQL_'+match[1]:'BACKUP_FAILED';
}
export function diagnosticoRespaldo(stage,error){
 const code=codigoRespaldo(error),etapa=etapas.has(stage)?stage:'respaldo';
 return `Respaldo R2 falló. Etapa: ${etapa}. Código: ${code}. ${mensajes[code]||'No se confirmó la copia; revisa el respaldo y sus herramientas.'}`;
}
