// Regenerates the localized store screenshots: node store-assets/src/localized.js
// The extension's real content scripts run on the mock playlist page, with its text translated.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { execFile } = require('child_process');

const root = path.join(__dirname, '..', '..');
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// ages follow the mock page's order: 2mo, 3w, 1y, 5d, 4mo, 2d, 8mo, 6h, 2w (YouTube's short forms).
const L = {
  es: { hl: 'es', ui: ['Buscar', 'Ver más tarde', '9 vídeos • Privada', '▶ Reproducir todo', 'Aleatorio'],
    ages: ['hace 2 m', 'hace 3 sem.', 'hace 1 a', 'hace 5 d', 'hace 4 m', 'hace 2 d', 'hace 8 m', 'hace 6 h', 'hace 2 sem.'],
    titles: ['Cómo construir un huerto elevado desde cero', 'Paseo tranquilo por el casco antiguo', 'Pan de masa madre para quienes siempre fallan', 'Cómo funcionan de verdad las mareas', 'Restauración de una lámpara de los años 60', 'Cinco acordes, veinte canciones', 'Equipaje ligero para una semana en la montaña', 'Cenas en una sartén para semanas ocupadas', 'Las matemáticas de los mapas'] },
  fr: { hl: 'fr', ui: ['Rechercher', 'À regarder plus tard', '9 vidéos • Privée', '▶ Tout lire', 'Aléatoire'],
    ages: ['il y a 2 m.', 'il y a 3 sem.', 'il y a 1 a', 'il y a 5 j', 'il y a 4 m.', 'il y a 2 j', 'il y a 8 m.', 'il y a 6 h', 'il y a 2 sem.'],
    titles: ['Construire un potager surélevé de A à Z', 'Balade matinale dans la vieille ville', 'Le pain au levain quand on rate toujours', 'Comment fonctionnent vraiment les marées', 'Restaurer une lampe de bureau des années 60', 'Cinq accords, vingt chansons', 'Voyager léger une semaine en montagne', 'Des dîners à la poêle pour les semaines chargées', 'Les maths cachées des cartes'] },
  de: { hl: 'de', ui: ['Suchen', 'Später ansehen', '9 Videos • Privat', '▶ Alle abspielen', 'Zufallsmix'],
    ages: ['vor 2 Monaten', 'vor 3 Wochen', 'vor 1 Jahr', 'vor 5 Tagen', 'vor 4 Monaten', 'vor 2 Tagen', 'vor 8 Monaten', 'vor 6 Std.', 'vor 2 Wochen'],
    titles: ['Ein Hochbeet von Grund auf bauen', 'Ruhiger Morgenspaziergang durch die Altstadt', 'Sauerteig für alle, bei denen er nie gelingt', 'Wie Gezeiten wirklich funktionieren', 'Eine Schreibtischlampe aus den 60ern restaurieren', 'Fünf Akkorde, zwanzig Lieder', 'Leicht packen für eine Woche in den Bergen', 'Pfannengerichte für volle Wochen', 'Die Mathematik hinter Landkarten'] },
  pt_BR: { hl: 'pt', ui: ['Pesquisar', 'Assistir mais tarde', '9 vídeos • Particular', '▶ Reproduzir tudo', 'Aleatório'],
    ages: ['há 2 meses', 'há 3 sem.', 'há 1 ano', 'há 5 dias', 'há 4 meses', 'há 2 dias', 'há 8 meses', 'há 6 h', 'há 2 sem.'],
    titles: ['Como construir um canteiro elevado do zero', 'Caminhada tranquila pelo centro histórico', 'Pão de fermentação natural para quem sempre erra', 'Como as marés realmente funcionam', 'Restaurando uma luminária dos anos 60', 'Cinco acordes, vinte músicas', 'Mala leve para uma semana na montanha', 'Jantares de uma panela só', 'A matemática por trás dos mapas'] },
  pt_PT: { hl: 'pt-PT', ui: ['Pesquisar', 'Ver mais tarde', '9 vídeos • Privada', '▶ Reproduzir tudo', 'Aleatório'],
    ages: ['há 2 meses', 'há 3 sem.', 'há 1 ano', 'há 5 dias', 'há 4 meses', 'há 2 dias', 'há 8 meses', 'há 6 h', 'há 2 sem.'],
    titles: ['Como construir um canteiro elevado de raiz', 'Passeio calmo pela zona histórica', 'Pão de massa-mãe para quem falha sempre', 'Como funcionam realmente as marés', 'Restaurar um candeeiro dos anos 60', 'Cinco acordes, vinte canções', 'Bagagem leve para uma semana na montanha', 'Jantares numa só frigideira', 'A matemática por detrás dos mapas'] },
  vi: { hl: 'vi', ui: ['Tìm kiếm', 'Xem sau', '9 video • Riêng tư', '▶ Phát tất cả', 'Trộn bài'],
    ages: ['2 tháng trước', '3 tuần trước', '1 năm trước', '5 ngày trước', '4 tháng trước', '2 ngày trước', '8 tháng trước', '6 giờ trước', '2 tuần trước'],
    titles: ['Tự đóng bồn trồng rau từ đầu', 'Dạo bộ buổi sáng qua phố cổ', 'Bánh mì men tự nhiên cho người hay làm hỏng', 'Thủy triều thực sự hoạt động ra sao', 'Phục chế đèn bàn thập niên 60', 'Năm hợp âm, hai mươi bài hát', 'Hành lý gọn nhẹ cho một tuần trên núi', 'Bữa tối một chảo cho tuần bận rộn', 'Toán học đằng sau bản đồ'] },
  ja: { hl: 'ja', ui: ['検索', '後で見る', '9 本の動画 • 非公開', '▶ すべて再生', 'シャッフル'],
    ages: ['2 か月前', '3 週間前', '1 年前', '5 日前', '4 か月前', '2 日前', '8 か月前', '6 時間前', '2 週間前'],
    titles: ['ゼロから作るレイズドベッド', '旧市街をゆっくり朝さんぽ', '何度も失敗した人のためのサワードウ', '潮の満ち引きの本当のしくみ', '1960年代のデスクランプを修復する', '5つのコードで20曲', '山で1週間過ごす軽量パッキング', '忙しい週のワンパン夕食', '地図の投影法に隠れた数学'] },
  ko: { hl: 'ko', ui: ['검색', '나중에 볼 동영상', '동영상 9개 • 비공개', '▶ 모두 재생', '셔플'],
    ages: ['2개월 전', '3주 전', '1년 전', '5일 전', '4개월 전', '2일 전', '8개월 전', '6시간 전', '2주 전'],
    titles: ['처음부터 만드는 틀밭 텃밭', '구시가지의 느긋한 아침 산책', '늘 실패하는 사람을 위한 사워도우', '밀물과 썰물은 실제로 어떻게 생길까', '1960년대 책상 램프 복원하기', '코드 다섯 개로 노래 스무 곡', '산에서 일주일, 가볍게 짐 싸기', '바쁜 주를 위한 팬 하나 저녁', '지도 투영법 속의 수학'] },
  zh_CN: { hl: 'zh-CN', ui: ['搜索', '稍后观看', '9 个视频 • 私享', '▶ 全部播放', '随机播放'],
    ages: ['2个月前', '3周前', '1年前', '5天前', '4个月前', '2天前', '8个月前', '6小时前', '2周前'],
    titles: ['从零开始搭一个高床菜园', '清晨漫步老城区', '总是失败的人也能做的酸面包', '潮汐到底是怎么形成的', '修复一盏 1960 年代的台灯', '五个和弦，二十首歌', '山里一周的轻装打包', '忙碌一周的一锅晚餐', '地图投影背后的数学'] },
  zh_TW: { hl: 'zh-TW', ui: ['搜尋', '稍後觀看', '9 部影片 • 私人', '▶ 全部播放', '隨機播放'],
    ages: ['2 個月前', '3 週前', '1 年前', '5 天前', '4 個月前', '2 天前', '8 個月前', '6 小時前', '2 週前'],
    titles: ['從零開始打造高架菜圃', '清晨漫步老城區', '老是失敗的人也能做的酸種麵包', '潮汐到底是怎麼形成的', '修復一盞 1960 年代的檯燈', '五個和弦，二十首歌', '山上一週的輕量打包', '忙碌週間的一鍋晚餐', '地圖投影背後的數學'] },
};
const EN_UI = ['>Search<', '>Watch later<', "videos.length + ' videos • Private'", '>▶ Play all<', '>Shuffle<'];

function localize(html, t) {
  const swap = (from, to) => { if (!html.includes(from)) throw new Error('mock page changed: ' + from); html = html.replace(from, () => to); };
  swap(EN_UI[0], `>${t.ui[0]}<`); swap(EN_UI[1], `>${t.ui[1]}<`); swap(EN_UI[2], JSON.stringify(t.ui[2]));
  swap(EN_UI[3], `>${t.ui[3]}<`); swap(EN_UI[4], `>${t.ui[4]}<`);
  swap('<html>', `<html lang="${t.hl}">`);
  swap('<script src="/logic.js">', `<script>window.ytcfg={get:(k)=>k==='HL'?'${t.hl}':undefined};</script><script src="/logic.js">`);
  swap('videos.forEach(([title', `videos.forEach((v,i)=>{v[0]=${JSON.stringify(t.titles)}[i];v[3]=${JSON.stringify(t.ages)}[i];});\n  videos.forEach(([title`);
  return html;
}

let current;
const scripts = ['logic.js', 'i18n.js', 'content.js'];
const server = http.createServer((req, res) => {
  const name = req.url.split('?')[0].slice(1);
  if (name === 'playlist') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(localize(fs.readFileSync(path.join(__dirname, 'mock-playlist.html'), 'utf8'), L[current]));
  } else if (scripts.includes(name)) {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
    res.end(fs.readFileSync(path.join(root, name)));
  } else { res.writeHead(404); res.end(); }
});

server.listen(0, '127.0.0.1', async () => {
  for (current of Object.keys(L)) {
    const dir = path.join(root, 'store-assets', 'localized', current);
    fs.mkdirSync(dir, { recursive: true });
    const out = path.join(dir, `screenshot-${current}.png`);
    await new Promise((resolve, reject) => execFile(chrome, ['--headless=new', '--hide-scrollbars',
      '--force-device-scale-factor=1', '--window-size=1280,800', '--virtual-time-budget=5000', `--screenshot=${out}`,
      `http://127.0.0.1:${server.address().port}/playlist?list=demo&shot=panel`], { timeout: 60000 }, (err) => (err ? reject(err) : resolve())));
    console.log(current);
  }
  server.close();
});
