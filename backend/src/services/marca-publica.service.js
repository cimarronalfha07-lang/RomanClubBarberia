import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {pool} from '../config/db.js';
import {uploadsPath} from '../config/almacenamiento.js';
import {asyncHandler} from '../utils/ApiError.js';

const defaultLogo=fileURLToPath(new URL('../../../frontend/public/img/logo.webp',import.meta.url));
let logoUrl='',checkedAt=0,checking;
const images=new Map();
export function invalidarMarcaPublica(){checkedAt=0;images.clear();}
export function archivoLogoPublico(url){
 // Only accept original uploaded logos; never fetch an arbitrary URL or path.
 return /^\/uploads\/site\/[a-f0-9-]+\.webp$/.test(url||'')?path.join(uploadsPath,'site',path.basename(url)):defaultLogo;
}
async function currentLogo(){
 if(Date.now()-checkedAt<60000)return logoUrl;
 if(!checking)checking=pool.query("SELECT valor FROM configuracion_sitio WHERE clave='logo_url'").then(([rows])=>{const next=rows[0]?.valor||'';if(next!==logoUrl)images.clear();logoUrl=next;checkedAt=Date.now();return logoUrl;}).finally(()=>{checking=null;});
 return checking;
}
export async function renderLogoPublico(file,size){
 return sharp(await readFile(file),{limitInputPixels:40000000}).rotate().resize(size,size,{fit:'contain',background:{r:10,g:10,b:15,alpha:1}}).png().toBuffer();
}
export function servirMarcaPublica(app){
 for(const [route,size] of [['/favicon.png',96],['/apple-touch-icon.png',180],['/logo-publico.png',512]]){
  app.get(route,asyncHandler(async(_req,res)=>{
   const url=await currentLogo(),key=url+'|'+size;
   if(!images.has(key)){
    const image=renderLogoPublico(archivoLogoPublico(url),size).catch(e=>{if(url)return renderLogoPublico(defaultLogo,size);throw e;});
    images.set(key,image);image.catch(()=>images.delete(key));
   }
   res.type('png').set('Cache-Control','public, max-age=3600').send(await images.get(key));
  }));
 }
}
