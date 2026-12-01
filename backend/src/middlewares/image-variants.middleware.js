import path from 'node:path';
import {uploadsPath} from '../config/almacenamiento.js';
import { stat, mkdir, writeFile, rename } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';

const uploads = uploadsPath;
const cache = path.join(uploads, '.optimized');
const sizes = new Set([96,320,480,768,1280]);
const pending = new Map();

// Derived images only: originals and database URLs stay intact. A source change
// produces a new cache key; each size is built once even under concurrent reads.
export async function imageVariant(req,res,next) {
  const width = Number(req.query.w);
  if (!sizes.has(width) || !['GET','HEAD'].includes(req.method)) return next();
  let source;
  try {
    source = path.resolve(uploads, '.' + decodeURIComponent(req.path));
    if (!source.startsWith(uploads + path.sep) || !/\.(png|jpe?g|webp)$/i.test(source) || source.startsWith(cache + path.sep)) return next();
    const info = await stat(source);
    if (!info.isFile()) return next();
    const key = createHash('sha256').update(`${source}:${info.size}:${info.mtimeMs}:${width}:webp-v1`).digest('hex');
    const output = path.join(cache, key + '.webp');
    try { await stat(output); } catch(e) {
      if (e.code !== 'ENOENT') throw e;
      if (!pending.has(key)) pending.set(key, (async()=>{
        await mkdir(cache,{recursive:true});
        const image = await sharp(source,{limitInputPixels:40000000}).rotate().resize({width,withoutEnlargement:true}).webp({quality:82}).toBuffer();
        const temp = output + '.' + randomUUID() + '.tmp';
        await writeFile(temp,image); await rename(temp,output);
      })().finally(()=>pending.delete(key)));
      await pending.get(key);
    }
    res.set('Vary','Accept-Encoding');
    res.sendFile(output,{maxAge:'1d'},error=>{if(error&&!res.headersSent)next(error);});
  } catch { next(); } // Unsupported images keep working through the original static route.
}
