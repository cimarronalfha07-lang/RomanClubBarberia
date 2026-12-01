import path from 'node:path';

export function configurarEntornoRailway(env,root){
  env.NODE_ENV='production';
  const defaults={
    TZ:'America/Bogota',UPLOADS_PATH:'/data/uploads',WHATSAPP_AUTH_PATH:'/data/whatsapp',
    BACKUP_DIR:'/data/backups',BACKUP_KEY_FILE:'/data/private/backup-recovery.key',
    FRONTEND_DIST_PATH:path.join(root,'frontend/dist'),COOKIE_SAME_SITE:'lax',
  };
  for(const [key,value] of Object.entries(defaults))if(!env[key])env[key]=value;
}
