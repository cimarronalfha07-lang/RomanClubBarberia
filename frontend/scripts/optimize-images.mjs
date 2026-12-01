import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
const originals = new URL('../assets/originals/', import.meta.url);
const output = new URL('../public/img/', import.meta.url);
for (const [source, target, width, quality] of [
  ['logo.png','logo.webp',640,85], ['logo.png','logo-small.webp',96,85],
  ['NiggaBarber.png','NiggaBarber.webp',675,82], ['NiggaBarber.png','NiggaBarber-480.webp',480,82],
  ['Barberia.png','Barberia.webp',672,82],
]) {
  const out = await sharp(fileURLToPath(new URL(source,originals))).rotate().resize({width,withoutEnlargement:true}).webp({quality}).toFile(fileURLToPath(new URL(target,output)));
  console.log(`${target}: ${out.size} bytes`);
}
