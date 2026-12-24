// Regenerates the languages screenshot from the panel's real text: node store-assets/src/languages.js
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..', '..');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function shoot(html, out) {
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'shot-')), 'page.html');
  fs.writeFileSync(tmp, html);
  execFileSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--hide-scrollbars',
    '--force-device-scale-factor=1', '--window-size=1280,800', '--screenshot=' + out, 'file://' + tmp], { stdio: 'ignore' });
  console.log(out);
}
const page = (bg, fg, title, sub, cards, css) => `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}body{width:1280px;height:800px;overflow:hidden;background:${bg};color:${fg};font-family:-apple-system,system-ui,sans-serif;text-align:center}
h1{font-size:40px;padding-top:22px}p.sub{font-size:19px;opacity:.75;margin-top:8px}.grid{display:grid;grid-template-columns:repeat(4,288px);gap:20px;justify-content:center;margin-top:24px;text-align:left}
:lang(ko){word-break:keep-all}${css}</style><h1>${title}</h1><p class="sub">${sub}</p><div class="grid">${cards}</div>`;
const { MESSAGES } = require(path.join(root, 'i18n.js'));
const SHOWN = [['es', 'Español'], ['de', 'Deutsch'], ['fr', 'Français'], ['pt_BR', 'Português'], ['ja', '日本語'], ['ko', '한국어'], ['zh_CN', '中文'], ['vi', 'Tiếng Việt']];
const cards = SHOWN.map(([key, label]) => {
  const m = MESSAGES[key];
  const row = (a, b) => `<div class="row"><span>${esc(m[a])}</span><span>${esc(m[b])}</span></div>`;
  return `<div class="card" lang="${key.replace('_', '-')}"><div class="name">${label}</div>
<h3>${esc(m.sortDuration)}</h3>${row('shortest', 'longest')}<h3>${esc(m.sortChannel)}</h3>${row('az', 'za')}
<h3>${esc(m.cleanUp)}</h3><div class="row danger"><span>${esc(m.removeOld)} 30 ${esc(m.daysAgo)}</span></div><div class="row danger"><span>${esc(m.removeWatched)} 80%</span></div>
<div class="fab">${esc(m.organize)}</div></div>`;
}).join('');
shoot(page('linear-gradient(135deg,#2a2b36,#111116)', '#fff', 'Speaks your language', 'English plus Spanish, German, French, Portuguese, Japanese, Korean, Chinese and Vietnamese', cards,
  `.card{background:#212121;border:1px solid #444;border-radius:14px;padding:14px;height:316px;display:flex;flex-direction:column;gap:4px}.name{font-size:17px;font-weight:700}
h3{font-size:11px;text-transform:uppercase;opacity:.65;margin-top:4px}.row{display:flex;gap:6px}.row span{flex:1;border:1px solid #777;border-radius:8px;padding:4px 6px;font-size:12px;text-align:center}
.danger span{border-color:#ff8a80;color:#ff8a80}.fab{margin-top:auto;background:#e11d1d;border-radius:22px;padding:7px;font-weight:600;font-size:14px;text-align:center}`),
  path.join(root, 'store-assets', 'screenshot4-languages.png'));
