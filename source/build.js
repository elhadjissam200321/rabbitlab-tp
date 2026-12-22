// Builds dist/RabbitLab-TP.html: one standalone file, no external resource.
const fs = require('fs'), path = require('path');
const src = (f) => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const V = path.join(__dirname, 'vendor', 'exercism');

// 1) Exercism stylesheets (AGPL-3.0), fonts inlined
const order = ['website', 'track', 'application', 'internal', 'signed-in', 'editor'];
const cssFiles = fs.readdirSync(path.join(V, 'css'));
let xcss = order.map(p => fs.readFileSync(path.join(V, 'css', cssFiles.find(f => f.startsWith(p + '-'))), 'utf8')).join('\n');
const fonts = fs.readdirSync(path.join(V, 'fonts'));
xcss = xcss.replace(/url\("?\/assets\/([^")]+\.woff2)"?\)/g, (m, name) => {
  const f = fonts.find(x => x === name);
  return f ? `url(data:font/woff2;base64,${fs.readFileSync(path.join(V, 'fonts', f)).toString('base64')})` : 'url(data:,)';
});
xcss = xcss.replace(/@font-face\s*\{[^}]*url\(data:,\)[^}]*\}/g, '');
xcss = xcss.replace(/url\("?\/assets\/[^")]+"?\)/g, 'none');

// 2) RabbitLab component styles, scoped so they never touch the Exercism chrome
function scope(css, prefix) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let out = '', i = 0;
  const skip = /^(html|body|a|button|:root|\*|::|button,|html,)/;
  while (i < css.length) {
    if (css.startsWith('/*', i)) { const j = css.indexOf('*/', i) + 2; i = j; continue; }
    const open = css.indexOf('{', i); if (open < 0) break;
    const head = css.slice(i, open).trim();
    if (head.startsWith('@media') || head.startsWith('@supports')) {
      let d = 1, j = open + 1; while (d && j < css.length) { if (css[j] === '{') d++; else if (css[j] === '}') d--; j++; }
      out += head + '{' + scope(css.slice(open + 1, j - 1), prefix) + '}\n'; i = j; continue;
    }
    let d = 1, j = open + 1; while (d && j < css.length) { if (css[j] === '{') d++; else if (css[j] === '}') d--; j++; }
    const body = css.slice(open, j);
    if (head.startsWith('@keyframes') || head === ':root') out += head + body + '\n';
    else {
      const sels = head.split(',').map(s => s.trim()).filter(s => s && !skip.test(s) && !/^body|^html/.test(s) && !/::-webkit-scrollbar|^::selection/.test(s));
      if (sels.length) out += sels.map(s => prefix + ' ' + s + (/^[.#\[]/.test(s) ? ',' + prefix + s : '')).join(',') + body + '\n';
    }
    i = j;
  }
  return out;
}
const mine = scope(src('style.css'), ':where(.rl,.overlay,.toast)') + '\n' + src('xm.css');
const css = xcss + '\n/* ==== RabbitLab ==== */\n' + mine;

const js = ['sim.js', 'exercises.js', 'quiz_parcours.js', 'project.js', 'ui.js'].map(f => `/* ==== ${f} ==== */\n` + src(f)).join('\n').replace(/<\/script/gi, '<\\/script');
let html = src('index.html');

html = html.split('/*STYLE*/').join(css.replace(/<\/style/gi, '<\\/style')).split('/*SCRIPTS*/').join(js);
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'RabbitLab-TP.html'), html);
console.log('dist/RabbitLab-TP.html', (html.length / 1024).toFixed(0) + ' KB');
