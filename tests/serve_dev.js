// Tiny local server: serves /public and runs api/answer.js with a stubbed model, for browser tests.
const http = require('http'), fs = require('fs'), path = require('path');
process.env.GROQ_API_KEY = 'dev';
global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'STUB ANSWER' } }] }) });
const handler = require('../api/answer.js');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm' };
http.createServer((req, res) => {
  if (req.url.startsWith('/api/answer')) {
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      req.body = b ? JSON.parse(b) : {};
      res.status = c => { res.statusCode = c; return res; };
      res.json = o => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
      handler(req, res);
    }); return;
  }
  let p = req.url.split('?')[0]; if (p === '/') p = '/index.html';
  const f = path.join(__dirname, '../public', p);
  if (!f.startsWith(path.join(__dirname, '../public')) || !fs.existsSync(f)) { res.statusCode = 404; return res.end('nf'); }
  res.setHeader('Content-Type', types[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(res);
}).listen(8765, () => console.log('up'));
