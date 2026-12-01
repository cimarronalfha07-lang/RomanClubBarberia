const causas={
  ECONNREFUSED:'No se acepta la conexión. Revisa DB_HOST, DB_PORT y que MySQL esté online.',
  ENOTFOUND:'No se encuentra el servidor. Revisa el dominio privado de DB_HOST.',
  EAI_AGAIN:'No se pudo resolver el dominio de MySQL; vuelve a comprobar la red privada.',
  ETIMEDOUT:'La conexión agotó el tiempo de espera. Revisa la red y el puerto interno de MySQL.',
  ER_ACCESS_DENIED_ERROR:'MySQL rechazó las credenciales. Revisa DB_USER y DB_PASSWORD.',
  ER_DBACCESS_DENIED_ERROR:'El usuario no tiene acceso a la base indicada en DB_NAME.',
  ER_BAD_DB_ERROR:'La base indicada en DB_NAME no existe.',
  ER_NO_SUCH_TABLE:'Faltan tablas. Comprueba la importación y DB_NAME.',
  ER_TABLEACCESS_DENIED_ERROR:'Faltan permisos del usuario de la aplicación sobre las tablas.',
  ER_SPECIFIC_ACCESS_DENIED_ERROR:'MySQL rechazó una operación por permisos insuficientes.',
  EACCES:'El proceso no tiene permisos sobre el almacenamiento persistente.',
  ENOENT:'Falta un archivo o directorio requerido para el arranque.',
};
export function diagnosticoArranque(error,etapa){
  const errores=[error,...(Array.isArray(error?.errors)?error.errors:[])];
  const codigo=errores.map(e=>e?.code).find(c=>Object.hasOwn(causas,c));
  return `No se pudo iniciar Roman Club. Etapa: ${etapa}. ${codigo?codigo+': '+causas[codigo]:'Revisa la configuración requerida para esta etapa.'}`;
}
