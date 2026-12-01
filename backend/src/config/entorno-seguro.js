import path from 'node:path';
import {correoConfigurado} from '../services/correo.service.js';

export function validarEntornoSeguro(env = process.env) {
  if (env.TRUST_PROXY_HOPS && !/^[1-5]$/.test(env.TRUST_PROXY_HOPS))
    throw new Error(
      "TRUST_PROXY_HOPS debe ser un número de proxies conocidos entre 1 y 5.",
    );
  if (env.NODE_ENV !== "production") return;
  const origins = (env.FRONTEND_URL || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (
    !origins.length ||
    origins.some((s) => {
      try {
        const u = new URL(s);
        return (
          u.protocol !== "https:" ||
          u.username ||
          u.password ||
          u.search ||
          u.hash ||
          u.pathname !== "/" ||
          u.hostname.includes("*")
        );
      } catch {
        return true;
      }
    })
  )
    throw new Error(
      "Producción requiere FRONTEND_URL con orígenes HTTPS exactos.",
    );
  if (!env.DB_USER || env.DB_USER.toLowerCase() === "root" || !env.DB_PASSWORD)
    throw new Error(
      "Producción requiere un usuario MySQL exclusivo con contraseña; no uses root.",
    );
  if (!correoConfigurado(env))
    throw new Error(
      "Producción requiere configurar el proveedor de correo para el acceso con código.",
    );
  for(const key of ['UPLOADS_PATH','WHATSAPP_AUTH_PATH'])
    if(!env[key] || !path.isAbsolute(env[key]))throw new Error(`Producción requiere ${key} en almacenamiento persistente y con ruta absoluta.`);
  const uploads=path.resolve(env.UPLOADS_PATH),privadas=[env.WHATSAPP_AUTH_PATH,env.BACKUP_DIR,env.BACKUP_KEY_FILE].filter(Boolean);
  for(const value of privadas){
    const privada=path.resolve(value);
    if(privada===uploads || privada.startsWith(uploads+path.sep) || uploads.startsWith(privada+path.sep))
      throw new Error('Los archivos privados y las imágenes públicas deben estar en carpetas separadas.');
  }
  if(env.RAILWAY_PROJECT_ID){
    if(!env.RAILWAY_VOLUME_MOUNT_PATH)throw new Error('Railway requiere un volumen para conservar imágenes y WhatsApp.');
    const volumen=path.resolve(env.RAILWAY_VOLUME_MOUNT_PATH);
    for(const value of [env.UPLOADS_PATH,...privadas]){
      const directory=path.resolve(value);
      if(!directory.startsWith(volumen+path.sep))throw new Error('El almacenamiento debe estar dentro del volumen de Railway.');
    }
    if(Number(env.RAILWAY_REPLICA_COUNT || 1)>1)throw new Error('WhatsApp y los avisos requieren una sola réplica en esta versión.');
  }
  if(env.COOKIE_SAME_SITE && !['lax','none'].includes(env.COOKIE_SAME_SITE))throw new Error('COOKIE_SAME_SITE debe ser lax o none.');
}
