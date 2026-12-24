// Regenerates the store screenshots: node store-assets/src/screenshots.js
const fs = require('fs');
const http = require('http');
const path = require('path');
const { execFile } = require('child_process');

const root = path.join(__dirname, '..', '..');
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const files = { '/playlist': 'store-assets/src/mock-playlist.html', '/logic.js': 'logic.js', '/i18n.js': 'i18n.js', '/content.js': 'content.js' };

const server = http.createServer((req, res) => {
  const file = files[req.url.split('?')[0]];
  if (!file) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': (file.endsWith('.js') ? 'text/javascript' : 'text/html') + '; charset=utf-8' });
  res.end(fs.readFileSync(path.join(root, file)));
});

server.listen(0, '127.0.0.1', async () => {
  const shots = ['panel', 'confirm', 'sorted'];
  for (let i = 0; i < shots.length; i++) {
    const out = path.join(root, 'store-assets', `screenshot${i + 1}-${shots[i]}.png`);
    const url = `http://127.0.0.1:${server.address().port}/playlist?list=demo&shot=${shots[i]}`;
    await new Promise((resolve, reject) => execFile(chrome, ['--headless=new', '--hide-scrollbars',
      '--force-device-scale-factor=1', '--window-size=1280,800', '--virtual-time-budget=5000',
      `--screenshot=${out}`, url], { timeout: 60000 }, (err) => (err ? reject(err) : resolve())));
    console.log(out);
  }
  server.close();
});
