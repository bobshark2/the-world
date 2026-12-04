import fs from 'fs';
import path from 'path';
const dist = process.argv[2], out = process.argv[3];
let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
html = html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/, (_, src) => {
  const js = fs.readFileSync(path.join(dist, src), 'utf8');
  if (/<\/script/i.test(js)) throw new Error('script tag in js');
  return '';
}).replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/, (_, href) =>
  `<style>${fs.readFileSync(path.join(dist, href), 'utf8')}</style>`);
// put the script at the end of body so the DOM exists
const src = fs.readFileSync(path.join(dist, 'index.html'), 'utf8').match(/src="([^"]+\.js)"/)[1];
const js = fs.readFileSync(path.join(dist, src), 'utf8');
html = html.replace('</body>', () => `<script type="module">${js}</script>\n</body>`);
if (/src="\/|href="\//.test(html)) throw new Error('unresolved asset reference');
fs.writeFileSync(out, html);
console.log('wrote', out, (html.length / 1e6).toFixed(2), 'MB');
