import {copyFile} from 'node:fs/promises';
for(const f of ['pdf.min.mjs','pdf.worker.min.mjs']) await copyFile('node_modules/pdfjs-dist/build/'+f,'public/'+f);
await copyFile('node_modules/pdfjs-dist/LICENSE','public/pdfjs-license.txt');
