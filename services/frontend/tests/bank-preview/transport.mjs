import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';

export function excelPreview(frontend, port) {
  const host = '127.0.0.1:' + port;
  const backend = spawn('docker', [
    'run','--rm','-i','--pull','never','--network','none','--read-only',
    '--tmpfs','/tmp:rw,nosuid,nodev,size=256m',
    '--mount','type=bind,source='+resolve(frontend,'../core_service')+',target=/source,readonly',
    '--entrypoint','python','saqbol-bank-import-check:local','-B','/source/tests/run_bank_import_preview.py'
  ], {windowsHide:true, stdio:['pipe','pipe','ignore']});
  let id = 0;
  const responses = new Map();
  const ready = new Promise((resolve, reject) => {
    const fail = () => {
      reject(new Error('Isolated bank preview failed. Check the saqbol-bank-import-check:local image.'));
      for (const callback of responses.values()) callback({status:503, data:{}});
    };
    backend.once('error', fail);
    backend.once('exit', fail);
    backend.stdin.on('error', fail);
    createInterface({input:backend.stdout}).on('line', line => {
      const message = JSON.parse(line);
      if (message.ready && message.isolated) resolve();
      else responses.get(message.id)?.(message);
    });
  });
  return {
    name:'isolated-excel-preview',
    transformIndexHtml: {order:'pre', handler: html => html.replace('/main.jsx','/excel.jsx')},
    async configureServer(server) {
      await ready;
      server.httpServer.once('close', () => backend.stdin.end());
      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith('/api/')) return next();
        if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://'+host)) {
          res.writeHead(403).end(); return;
        }
        const parts = [];
        let bytes = 0;
        for await (const part of req) {
          if ((bytes += part.length) > 1024*1024) {res.writeHead(413).end();return}
          parts.push(part);
        }
        const requestId = ++id;
        const timer = setTimeout(() => responses.get(requestId)?.({status:504,data:{}}), 30000);
        responses.set(requestId, ({status, data}) => {
          clearTimeout(timer);
          responses.delete(requestId);
          const binary = data?.xlsx;
          const type = binary ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/json';
          res.writeHead(status, {'Content-Type':type,'Cache-Control':'no-store'});
          res.end(binary ? Buffer.from(binary,'base64') : JSON.stringify(data));
        });
        backend.stdin.write(JSON.stringify({id:requestId,method:req.method,path:req.url.slice(4),
          type:req.headers['content-type'] || 'application/json',body:Buffer.concat(parts).toString('base64')})+'\n');
      });
    }
  };
}
