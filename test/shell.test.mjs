import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  renderShell,
  renderToolShell,
  renderFullscreenToolShell,
  escapeHtml,
  serializeJsonForScript,
  LATIN_UNICODE_RANGE,
  excludeGeneralPunctuationRange,
  renderFontFaceCss,
} from '../src/shell.mjs';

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

test('renderToolShell keeps compatible drawer and .article-content shell while omitting article-only controls and dock', () => {
  const html = renderToolShell({
    title: 'Search Tool',
    contentHtml: '<div id="tool-root" class="shirone-tool-qsearch"><input type="search" /></div>',
    stylesheets: ['./tool.css'],
    scripts: ['./tool.js'],
    nav: [{ label: 'Tools', href: './' }],
    dockHtml: '<div id="float-dock">dock</div>',
  });
  assert.match(html, /<body data-shell-mode="tool" data-slash-owner="tool">/);
  assert.ok(!html.includes('data-tool-layout="fullscreen"'));
  assert.ok(html.includes('id="m3-drawer"'));
  assert.ok(html.includes('id="drawer-toggle"'));
  assert.ok(html.includes('class="drawer-nav-link"'));
  assert.ok(html.includes('<article class="article-content"><div id="tool-root" class="shirone-tool-qsearch"><input type="search" /></div></article>'));
  assert.ok(!html.includes('data-reader-dock'));
  assert.ok(!html.includes('id="answer-toggle-btn"'));
  assert.ok(!html.includes('data-reading-width-set='));
  assert.ok(html.includes('<link rel="stylesheet" href="./tool.css">'));
  assert.ok(html.includes('<script src="./tool.js" defer></script>'));
});

test('renderFullscreenToolShell and renderToolShell({ fullscreen: true }) bypass sidebar, TOC, prose, and dock by default', () => {
  for (const render of [renderFullscreenToolShell, (opts) => renderToolShell({ ...opts, fullscreen: true })]) {
    const html = render({
      title: 'Fullscreen Tool',
      contentHtml: '<div id="tool-root"><input type="search" /></div>',
      tocHtml: '<nav>ignored</nav>',
      nav: [{ label: 'Ignored' }],
      dockHtml: '<div id="float-dock">dock</div>',
    });
    assert.match(html, /<body data-shell-mode="tool" data-tool-layout="fullscreen" data-slash-owner="tool">/);
    assert.ok(!html.includes('id="m3-drawer"'));
    assert.ok(!html.includes('class="m3-toc"'));
    assert.ok(!html.includes('class="article-content"'));
    assert.ok(!html.includes('data-reader-dock'));
    assert.ok(!html.includes('id="answer-toggle-btn"'));
    assert.ok(html.includes('<main class="tool-content"><div id="tool-root"><input type="search" /></div></main>'));
  }

  const withOptInDock = renderFullscreenToolShell({
    title: 'Dock Tool',
    contentHtml: '<div id="tool-root"></div>',
    dockHtml: '<div id="float-dock">dock</div>',
    includeDock: true,
    includeHeader: false,
    includePrefsBootScript: false,
  });
  assert.ok(withOptInDock.includes('data-tool-dock="true"'));
  assert.ok(!withOptInDock.includes('class="m3-top-app-bar'));
  assert.ok(!withOptInDock.includes('prefs-ready'));
});

test('renderShell emits article data-shell-mode, prefs boot script, paper presets, answer slot, and dock', () => {
  const plain = renderShell({ title: 'Plain', contentHtml: '<p>No answers</p>' });
  assert.match(plain, /<body data-shell-mode="article">/);
  assert.ok(plain.includes('prefs-ready'));
  assert.ok(plain.includes('data-mode'));
  assert.ok(plain.includes('"--hue"'));
  assert.ok(plain.includes('"--primary-h"'));
  assert.ok(plain.includes('"--base-font-size"'));
  assert.ok(plain.includes('"--sidebar-width"'));
  assert.ok(plain.includes('data-paper-set="gray"'));
  assert.ok(plain.includes('data-paper-set="green"'));
  assert.ok(plain.includes('data-paper-set="cream"'));
  assert.ok(plain.includes('data-paper-set="dark"'));
  assert.ok(!plain.includes('data-theme-set="gray"'));
  assert.ok(plain.includes('data-reading-width-set="wide"'));
  assert.ok(!plain.includes('id="answer-toggle-btn"'));

  const withAnswer = renderShell({
    title: 'Quiz',
    lang: 'zh',
    contentHtml: '<details data-answer><summary>Answer 1</summary><p>42</p></details><details data-answer><summary>Answer 2</summary><p>99</p></details>',
    dockHtml: '<div id="dock">hi</div>',
  });
  assert.ok(withAnswer.includes('id="answer-control"'));
  assert.ok(withAnswer.includes('id="answer-toggle-btn"'));
  assert.ok(withAnswer.includes('<span id="answer-toggle-count" class="answer-split-count">2题</span>'));
  assert.ok(withAnswer.includes('aria-haspopup="menu"'));
  assert.ok(withAnswer.includes('role="menuitemradio" data-answer-state="hidden" aria-checked="false">隐藏全部答案</button>'));
  assert.ok(withAnswer.includes('role="menuitemradio" data-answer-state="collapsed" aria-checked="true">收起全部答案</button>'));
  assert.ok(withAnswer.includes('role="menuitemradio" data-answer-state="expanded" aria-checked="false">展开全部答案</button>'));
  assert.ok(withAnswer.includes('data-reader-dock'));

  const toolWithAnswer = renderToolShell({
    title: 'Tool Quiz',
    contentHtml: '<details data-answer><summary>A</summary><p>1</p></details>',
  });
  assert.ok(!toolWithAnswer.includes('id="answer-control"'));
  assert.ok(!toolWithAnswer.includes('id="answer-toggle-btn"'));

  const optInHidden = renderShell({
    title: 'SPA Shell',
    contentHtml: '<p>Initial</p>',
    includeAnswerToggle: true,
  });
  assert.ok(optInHidden.includes('id="answer-toggle-btn"'));
  assert.ok(optInHidden.includes('hidden aria-hidden="true"'));
});

test('font-face helpers exclude U+2000-206F for Latin fonts and emit lazy external font links', () => {
  assert.equal(excludeGeneralPunctuationRange('U+0000-20FF'), 'U+0000-1FFF, U+2070-20FF');
  assert.equal(excludeGeneralPunctuationRange('U+2000-206F'), '');
  assert.ok(!LATIN_UNICODE_RANGE.includes('2000-'));

  const css = renderFontFaceCss([
    { family: 'Inter', src: '/fonts/inter.woff2', format: 'woff2', unicodeRange: 'U+0000-20FF' },
    { family: 'Noto Serif SC', src: '/fonts/noto.woff2', format: 'woff2', cjk: true, unicodeRange: 'U+2000-206F, U+4E00-9FFF' },
  ]);
  assert.match(css, /font-family: "Inter";[\s\S]*unicode-range: U\+0000-1FFF, U\+2070-20FF;/);
  assert.match(css, /font-family: "Noto Serif SC";[\s\S]*unicode-range: U\+2000-206F, U\+4E00-9FFF;/);

  const html = renderShell({
    title: 'Fonts',
    contentHtml: '<p>中“英”测试</p>',
    externalFonts: ['https://example.com/fonts.css'],
    fonts: [{ family: 'Inter', src: '/fonts/inter.woff2', format: 'woff2' }],
  });
  assert.ok(html.includes('<link rel="stylesheet" href="https://example.com/fonts.css" media="print" data-lazy-font>'));
  assert.ok(html.includes('<style data-shirone-fonts>'));
  assert.ok(html.includes('font-display: swap;'));
});

test('renderShell validates required title and body attribute names', () => {
  assert.throws(() => renderShell({ title: '' }), TypeError);
  assert.throws(() => renderShell({ title: 'Ok', bodyAttrs: { 'bad attr': '1' } }), TypeError);
  assert.throws(() => renderShell({ title: 'Ok', data: [{ id: '', value: {} }] }), TypeError);
});

test('renderShell emits every core DOM hook ID expected by shirone-reader.js and CSS', () => {
  const html = renderShell({ title: 'Contract', contentHtml: '<p>x</p>', tocHtml: '<nav></nav>', footerHtml: '<p>f</p>' });
  const optionalExternalIds = new Set([
    'search-panel', 'search-toggle',
    'answer-control', 'answer-toggle-btn', 'answer-toggle-count', 'answer-menu-btn', 'answer-menu',
  ]);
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

test('renderShell localizes sidebar, toggle-all initial state, aria-labels, and palette controls for zh-CN', () => {
  const expandedHtml = renderShell({
    title: '课程',
    lang: 'zh-CN',
    nav: [{ label: '第一章', expanded: true, children: [{ label: '第一节', href: './s1/' }] }],
    contentHtml: '<p>正文</p>',
  });
  assert.ok(expandedHtml.includes('<span id="toggle-all-text">全部收起</span>'));
  assert.ok(expandedHtml.includes('aria-label="收起侧栏"'));
  assert.ok(expandedHtml.includes('aria-label="切换侧栏"'));
  assert.ok(expandedHtml.includes('aria-label="主题设置"'));
  assert.ok(expandedHtml.includes('<span class="palette-title">主题</span>'));
  assert.ok(expandedHtml.includes('>重置</button>'));
  assert.ok(expandedHtml.includes('>模式</span>'));
  assert.ok(expandedHtml.includes('>浅色</button>'));
  assert.ok(expandedHtml.includes('>深色</button>'));
  assert.ok(expandedHtml.includes('>纸色</span>'));
  for (const label of ['灰', '绿', '米', '暗', '宽度', '默认', '宽屏', '铺满', '隐藏侧栏', '隐藏目录', '色相', '预设', '随机', '字号']) {
    assert.ok(expandedHtml.includes(label), `missing localized zh label: ${label}`);
  }
  assert.ok(!expandedHtml.includes('>Expand all<'));
  assert.ok(!expandedHtml.includes('>Hide sidebar<'));

  const collapsedHtml = renderShell({
    title: '课程',
    lang: 'zh-CN',
    nav: [{ label: '第一章', expanded: false, children: [{ label: '第一节', href: './s1/' }] }],
    contentHtml: '<p>正文</p>',
  });
  assert.ok(collapsedHtml.includes('<span id="toggle-all-text">全部展开</span>'));
});
