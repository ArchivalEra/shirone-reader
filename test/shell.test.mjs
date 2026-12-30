import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderShell, renderToolShell, escapeHtml, serializeJsonForScript } from '../src/shell.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CORE_CSS = fs.readFileSync(path.join(ROOT, 'src/shirone-reader.css'), 'utf8');
const CORE_JS = fs.readFileSync(path.join(ROOT, 'src/shirone-reader.js'), 'utf8');

test('escapeHtml and serializeJsonForScript neutralize markup and script breakout', () => {
  assert.equal(escapeHtml('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  const raw = serializeJsonForScript({ msg: '</script>\u2028\u2029' });
  assert.ok(!raw.includes('</script>'));
  assert.ok(raw.includes('\\u003c/script>'));
  assert.ok(raw.includes('\\u2028') && raw.includes('\\u2029'));
});

test('renderShell renders article layout with nav, breadcrumbs, meta, config, and escaping', () => {
  const html = renderShell({
    title: 'Guide <1>',
    siteTitle: 'Docs',
    lang: 'zh',
    description: 'Desc "quoted"',
    pageVer: 'pv1',
    machineHash: 'mh1',
    staleMetaNames: { pageVer: 'doc-ver', machineHash: 'shell-ver' },
    staleCheck: false,
    stylesheets: ['./assets/shirone-reader.css'],
    scripts: ['./assets/shirone-reader.js', { src: './assets/app.mjs', type: 'module' }],
    readerConfig: { lang: 'zh', note: '</script>' },
    data: [{ id: 'builtin-data', value: { items: ['</script>'] } }],
    nav: [
      { label: 'Section' },
      { label: 'Group', expanded: true, children: [{ label: 'Page 1', href: './p1/', active: true }] },
    ],
    breadcrumbs: [{ label: 'Home', href: './' }, { label: 'Guide' }],
    contentHtml: '<h2>Hello</h2><p>World</p>',
    tocHtml: '<ul><li class="toc-item"><a href="#hello">Hello</a></li></ul>',
    footerHtml: '<p>MIT</p>',
  });

  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<html lang="zh" data-stale-check="off">/);
  assert.ok(!html.includes('data-slash-owner="tool"'));
  assert.ok(html.includes('<title>Guide &lt;1&gt;</title>'));
  assert.ok(html.includes('<meta name="description" content="Desc &quot;quoted&quot;">'));
  assert.ok(html.includes('<meta name="doc-ver" content="pv1">'));
  assert.ok(html.includes('<meta name="shell-ver" content="mh1">'));
  assert.ok(html.includes('window.SHIRONE_READER_CONFIG = {"lang":"zh","note":"\\u003c/script>"};'));
  assert.ok(html.includes('<script id="builtin-data" type="application/json">{"items":["\\u003c/script>"]}</script>'));
  assert.ok(html.includes('<script src="./assets/shirone-reader.js" defer></script>'));
  assert.ok(html.includes('<script src="./assets/app.mjs" type="module"></script>'));
  assert.ok(html.includes('<article class="article-content"><h2>Hello</h2><p>World</p></article>'));
  assert.ok(html.includes('<aside class="m3-toc"><ul><li class="toc-item">'));
  assert.ok(html.includes('<footer class="site-footer"><p>MIT</p></footer>'));
  assert.ok(html.includes('drawer-nav-group expanded'));
  assert.ok(html.includes('aria-current="page">Guide</span>'));
});

test('renderToolShell mounts raw HTML tool fragment with data-slash-owner="tool"', () => {
  const html = renderToolShell({
    title: 'Search Tool',
    contentHtml: '<div id="tool-root"><input type="search" /></div>',
    stylesheets: ['./tool.css'],
    scripts: ['./tool.js'],
  });
  assert.match(html, /<body data-slash-owner="tool">/);
  assert.ok(html.includes('<article class="article-content"><div id="tool-root"><input type="search" /></div></article>'));
  assert.ok(html.includes('<link rel="stylesheet" href="./tool.css">'));
  assert.ok(html.includes('<script src="./tool.js" defer></script>'));
});

test('renderShell validates required title and body attribute names', () => {
  assert.throws(() => renderShell({ title: '' }), TypeError);
  assert.throws(() => renderShell({ title: 'Ok', bodyAttrs: { 'bad attr': '1' } }), TypeError);
  assert.throws(() => renderShell({ title: 'Ok', data: [{ id: '', value: {} }] }), TypeError);
});

test('renderShell emits every core DOM hook ID expected by shirone-reader.js and CSS', () => {
  const html = renderShell({ title: 'Contract', contentHtml: '<p>x</p>', tocHtml: '<nav></nav>', footerHtml: '<p>f</p>' });
  const optionalExternalIds = new Set(['search-panel', 'search-toggle']);
  const jsIds = [...new Set([...CORE_JS.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1]))]
    .filter((id) => !optionalExternalIds.has(id));
  for (const id of jsIds) {
    assert.ok(html.includes(`id="${id}"`), `renderShell missing DOM hook #${id} used by shirone-reader.js`);
  }
  const requiredClasses = [
    '.site-shell', '.m3-drawer', '.main-column', '.m3-top-app-bar', '.layout-container',
    '.content-wrapper', '.article-container', '.article-content', '.m3-toc', '.site-footer',
    '.stale-top-indicator', '.palette-popover',
  ];
  for (const cls of requiredClasses) {
    const bare = cls.slice(1);
    assert.ok(html.includes(bare), `renderShell missing class ${cls}`);
    assert.match(CORE_CSS, new RegExp(`\\${cls}\\b`), `shirone-reader.css missing selector ${cls}`);
  }
});
