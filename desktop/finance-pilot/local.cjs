'use strict';
const http = require('node:http');

// Fixed endpoints only. Never follow redirects, reuse an agent or return service data.
function checkLocal(index) {
  if (index !== 0 && index !== 1) return Promise.resolve(null);
  const [port, path] =
    index === 0 ? [11434, '/api/tags'] : [1234, '/v1/models'];
  return new Promise((resolve) => {
    const req = http.get(
      { hostname: '127.0.0.1', port, path, agent: false },
      (res) => {
        if (res.statusCode !== 200) {
          res.destroy();
          resolve(null);
          return;
        }
        let size = 0;
        const chunks = [];
        res.on('error', () => resolve(null));
        res.on('data', (b) => {
          size += b.length;
          if (size > 256 * 1024) {
            res.destroy();
            resolve(null);
            return;
          }
          chunks.push(b);
        });
        res.on('end', () => {
          try {
            const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            const list = index === 0 ? data.models : data.data;
            resolve(Array.isArray(list) ? list.length : null);
          } catch {
            resolve(null);
          }
        });
      },
    );
    const deadline = setTimeout(() => {
      req.destroy();
      resolve(null);
    }, 2500);
    req.on('error', () => resolve(null));
    req.once('close', () => {
      clearTimeout(deadline);
      resolve(null);
    });
  });
}
module.exports = { checkLocal };
