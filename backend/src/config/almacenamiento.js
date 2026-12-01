import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdir,access} from 'node:fs/promises';
import {constants} from 'node:fs';

const backend=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
export const uploadsPath=path.resolve(process.env.UPLOADS_PATH || path.join(backend,'src/uploads'));
export const whatsappPath=path.resolve(process.env.WHATSAPP_AUTH_PATH || path.join(backend,'.baileys_auth'));

export async function prepararAlmacenamiento(){
  for(const directory of [uploadsPath,whatsappPath]){
    await mkdir(directory,{recursive:true,mode:0o700});
    await access(directory,constants.R_OK|constants.W_OK);
  }
}
