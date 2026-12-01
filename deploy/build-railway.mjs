import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {rm} from 'node:fs/promises';

const root=fileURLToPath(new URL('../',import.meta.url));
const npm=process.platform==='win32'?'npm.cmd':'npm';
const args=['--prefix','frontend','run','build'];
// Windows requires cmd for npm.cmd; all arguments are fixed, without user input.
const child=spawn(npm,args,{cwd:root,shell:process.platform==='win32',stdio:'inherit',env:{...process.env,VITE_API_URL:''}});
const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
if(code!==0)process.exit(code || 1);
if(process.argv.includes('--release')){
  // Release builds discard frontend tools. Ordinary local builds preserve them.
  const dependencies=path.resolve(root,'frontend/node_modules');
  if(path.dirname(dependencies)!==path.resolve(root,'frontend'))throw new Error('Directorio de dependencias fuera del proyecto.');
  await rm(dependencies,{recursive:true,force:true});
}
