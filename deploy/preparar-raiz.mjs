import {mkdir,writeFile} from 'node:fs/promises';

// Railpack's Node provider copies this root directory into its runtime layer.
// Application dependencies remain in backend/node_modules.
const dependencies=new URL('../node_modules/',import.meta.url);
await mkdir(dependencies,{recursive:true});
await writeFile(new URL('.railpack-root',dependencies),'Dependencies live in backend/node_modules\n');
