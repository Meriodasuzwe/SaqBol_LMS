import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {excelPreview} from './bank-preview/transport.mjs';
import {ocrAssets} from '../ocrAssets.mjs';
const frontend=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const excel=process.argv.includes('--excel');
const port=excel?4191:4181;
const server=await createServer({configFile:false,envDir:false,envPrefix:'__BANK_PREVIEW_UNUSED__',root:resolve(frontend,'tests/bank-preview'),publicDir:false,
  plugins:[ocrAssets(),...(excel?[excelPreview(frontend,port)]:[]),react(),tailwindcss()],
  server:{host:'127.0.0.1',port,strictPort:true,open:false,fs:{allow:[frontend]},
    headers:{'Content-Security-Policy':`default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws://127.0.0.1:${port}; font-src 'self'; frame-src 'none'`}}});
await server.listen();console.log('Synthetic bank preview: http://127.0.0.1:'+port);
