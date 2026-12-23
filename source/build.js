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
// Couleurs et police de la présentation (thème Metropolis) : marine #002060, ardoise #23373B, turquoise #2E8FB8, vert #14B03D, rouge #BF0000.
const RECOLOR = { '#604fcd': '#002060', '#4b3ab3': '#002060', '#3d2f9e': '#002060', '#5d52c9': '#002060', '#4b3fc7': '#002060', '#7c4dff': '#002060',
  '#130b43': '#23373b', '#1d2430': '#23373b', '#26215c': '#23373b', '#5c5589': '#4a5a5e', '#2e57e8': '#2e8fb8', '#1e88e5': '#2e8fb8', '#9e00ff': '#2e8fb8',
  '#f0eefd': '#e8eef5', '#f6f4ff': '#eef3f8', '#eef0ff': '#e8eef5', '#e1ebff': '#e3eef5', '#e8f0ff': '#e3eef5', '#e6e3f8': '#dde4ea', '#ececf6': '#e4e8ec', '#e2e0f0': '#dde4ea', '#c9c4ea': '#b9c6d3',
  '#ff6600': '#2e8fb8', '#271b72': '#002060', '#3b2a93': '#002060', '#453a8f': '#23373b', '#3e2f9e': '#002060', '#2f2768': '#23373b', '#3e2ea5': '#002060', '#3b2b9c': '#002060', '#4b3db4': '#002060', '#5042ad': '#002060', '#5141bd': '#002060', '#190f5c': '#23373b', '#7c4dce': '#2e8fb8',
  '#a9a0e4': '#9ab8cc', '#a99ceb': '#9ab8cc', '#b0a8e3': '#a7c1d2', '#9d94da': '#8fb0c6', '#b9b0ee': '#b3cada', '#afa5e6': '#a7c1d2', '#a79bea': '#9ab8cc', '#8c82c8': '#7fa3bb', '#b8b0ee': '#b3cada', '#b4abeb': '#adc5d6', '#8b7ee8': '#6f9cb8', '#7d6fe0': '#5f90b0', '#8370ff': '#2e8fb8', '#ff8a00': '#2e8fb8', '#d93025': '#bf0000', '#ffb27a': '#9cc9dc', '#fff1e6': '#e8f3f8' };
const recolor = (t) => t.replace(/#[0-9a-fA-F]{6}\b/g, (h) => h === '#FF6600' ? h : RECOLOR[h.toLowerCase()] || h).replace(/rgba?\(\s*19\s*,\s*11\s*,\s*67/g, (m) => m.replace(/19\s*,\s*11\s*,\s*67/, '35, 55, 59')).replace(/rgba?\(\s*(39\s*,\s*27\s*,\s*114|79\s*,\s*72\s*,\s*160)/g, (m, g) => m.replace(g, '0, 32, 96')).replace(/rgba?\(\s*96\s*,\s*79\s*,\s*205/g, (m) => m.replace(/96\s*,\s*79\s*,\s*205/, '0, 32, 96'));
const FIRA = [400, 500, 600, 700].map(w => `@font-face{font-family:"Fira Sans";font-style:normal;font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(__dirname, 'vendor/fira', `fira-sans-latin-${w}-normal.woff2`)).toString('base64')}) format("woff2")}`).join('\n');
const FONT_RULE = 'html body,body :not(code):not(pre):not(kbd):not(samp):not(.font-mono):not([class*="mono"]):not(.cm-editor *):not(.cm-content):not(.cm-line){font-family:"Fira Sans","Segoe UI",system-ui,sans-serif!important}';
const css = recolor(xcss + '\n/* ==== RabbitLab ==== */\n' + mine) + '\n' + FIRA + '\n' + FONT_RULE;

const jsRaw = ['sim.js', 'exercises.js', 'quiz_parcours.js', 'project.js', 'ui.js'].map(f => `/* ==== ${f} ==== */\n` + src(f)).join('\n').replace(/<\/script/gi, '<\\/script');
const js = recolor(jsRaw);
let html = src('index.html');

html = html.split('/*STYLE*/').join(css.replace(/<\/style/gi, '<\\/style')).split('/*SCRIPTS*/').join(js);
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'RabbitLab-TP.html'), html);
console.log('dist/RabbitLab-TP.html', (html.length / 1024).toFixed(0) + ' KB');
