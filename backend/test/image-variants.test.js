import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, rm, readdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import app from '../src/app.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/uploads');
test('Imágenes optimizadas: tamaño, caché, concurrencia, originales y actualización', async()=>{
  const dir = path.join(root, 'qa-imagen-' + Date.now());
  assert(dir.startsWith(root + path.sep));
  await mkdir(dir,{recursive:true});
  const file = path.join(dir,'original.png');
  const original = await sharp({create:{width:1600,height:900,channels:3,background:'#c9a24b'}}).png().toBuffer();
  await writeFile(file,original);
  const server = app.listen(0,'127.0.0.1');
  await new Promise(r=>server.once('listening',r));
  const base = `http://127.0.0.1:${server.address().port}/uploads/${path.basename(dir)}/original.png`;
  const created = [];
  try {
    const before = new Set(await readdir(path.join(root,'.optimized')).catch(()=>[]));
    const responses = await Promise.all([1,2].map(()=>fetch(base+'?w=480')));
    for(const response of responses) {
      assert.equal(response.status,200); assert.match(response.headers.get('content-type'),/image\/webp/);
      assert.match(response.headers.get('cache-control'),/max-age=86400/);
      const meta = await sharp(Buffer.from(await response.arrayBuffer())).metadata(); assert.equal(meta.width,480);assert.equal(meta.height,270);
    }
    const after = await readdir(path.join(root,'.optimized'));
    created.push(...after.filter(f=>!before.has(f))); assert.equal(created.length,1);
    const raw = await fetch(base);assert.match(raw.headers.get('content-type'),/image\/png/);assert.deepEqual(Buffer.from(await raw.arrayBuffer()),original);
    const invalid = await fetch(base+'?w=999999');assert.match(invalid.headers.get('content-type'),/image\/png/);
    const changed = await sharp({create:{width:1200,height:600,channels:3,background:'#050507'}}).png().toBuffer();await writeFile(file,changed);
    const updated = await fetch(base+'?w=480');assert.equal((await sharp(Buffer.from(await updated.arrayBuffer())).metadata()).height,240);
    const final = await readdir(path.join(root,'.optimized'));created.push(...final.filter(f=>!before.has(f)&&!created.includes(f)));
    assert.equal(created.length,2);assert.deepEqual(await readFile(file),changed);
    assert.equal((await fetch(base.replace('/original.png','/%2e%2e%2f%2e%2e%2fpackage.json')+'?w=480')).status,404);
  } finally {
    await new Promise(r=>server.close(r));
    await rm(dir,{recursive:true,force:true});
    for(const f of created) await rm(path.join(root,'.optimized',f),{force:true});
  }
});
