import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CORE_CSS = fs.readFileSync(path.join(ROOT, 'src/shirone-reader.css'), 'utf8');
const MATH_CSS = fs.readFileSync(path.join(ROOT, 'src/math.css'), 'utf8');
const GLOSS_CSS = fs.readFileSync(path.join(ROOT, 'src/glossary.css'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'src/shirone-reader.js'), 'utf8');

function makeEnv({ lang = 'en', config = {}, pathname = '/docs/', staleOff = false, metas = null, fetchHtml = '' } = {}) {
  const noop = () => {};
  const listeners = { doc: {}, win: {} };
  let barHidden = true;
  let barText = '';
  const staleBar = {
    get hidden() { return barHidden; },
    set hidden(v) { barHidden = v; },
    querySelector: (s) => (s === '.stale-top-indicator__text'
      ? { set textContent(v) { barText = v; }, get textContent() { return barText; } }
      : null),
  };
  const docEl = {
    lang,
    style: { setProperty: noop, removeProperty: noop, getPropertyValue: () => '' },
    setAttribute: noop,
    getAttribute: (k) => (k === 'data-stale-check' && staleOff ? 'off' : (k === 'data-theme' ? 'light' : '')),
    classList: { toggle: noop, add: noop, remove: noop, contains: () => false },
  };
  const doc = {
    documentElement: docEl,
    body: { classList: docEl.classList, style: docEl.style, getAttribute: () => '', addEventListener: noop },
    readyState: 'complete',
    visibilityState: 'visible',
    activeElement: null,
    getElementById: (id) => (id === 'stale-page-indicator' ? staleBar : null),
    querySelector: (s) => {
      if (!metas) return null;
      const m = /^meta\[name="([^"]+)"\]$/.exec(s);
      if (m && m[1] in metas) return { getAttribute: () => metas[m[1]] };
      return null;
    },
    querySelectorAll: () => [],
    addEventListener: (ev, fn) => { (listeners.doc[ev] ||= []).push(fn); },
  };
  const win = {
    SHIRONE_READER_CONFIG: config,
    innerWidth: 1280,
    scrollY: 0,
    pageYOffset: 0,
    location: { pathname, search: '', hash: '', reload: noop },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    matchMedia: () => ({ matches: false, addEventListener: noop }),
    getComputedStyle: () => ({ getPropertyValue: () => '', backgroundColor: 'rgb(255, 255, 255)' }),
    requestAnimationFrame: (fn) => fn(),
    setTimeout: (fn) => { fn(); return 0; },
    clearTimeout: noop,
    fetch: async () => ({ ok: true, text: async () => fetchHtml }),
    scrollTo: noop,
    addEventListener: (ev, fn) => { (listeners.win[ev] ||= []).push(fn); },
    document: doc,
  };
  win.window = win;
  const ctx = vm.createContext({
    ...win,
    navigator: { clipboard: { writeText: async () => {} } },
    Set, Array, Math, Number, String, Boolean, Object, Promise, Date, RegExp,
    console: { error: noop, warn: noop, log: noop },
  });
  vm.runInContext(JS, ctx);
  return { win, bar: () => ({ hidden: barHidden, text: barText }), ctx };
}

test('CSS exports are cleanly layered into core, math, and glossary', () => {
  assert.doesNotMatch(CORE_CSS, /\.sym-gloss\b/, 'core CSS should not bundle glossary styles');
  assert.doesNotMatch(CORE_CSS, /\.katex-scroll-container\b/, 'core CSS should not bundle math styles');
  assert.match(MATH_CSS, /\.katex-scroll-container\b/);
  assert.match(MATH_CSS, /\.math-display\b/);
  assert.match(GLOSS_CSS, /a\.sym-gloss\b/);
  assert.match(GLOSS_CSS, /\.sym-gloss-pop\b/);
});

test('JS core has no repo-specific hardcoded paths and delegates copy buttons', () => {
  assert.ok(!JS.includes('工具包'), 'JS must not hardcode consumer folder names');
  assert.ok(!JS.includes('%E5%B7%A5%E5%85%B7%E5%8C%85'));
  assert.match(JS, /addEventListener\(["']click["'],\s*async\s*\(e\)\s*=>/);
  assert.match(JS, /closest\(["']\.copy-btn["']\)/);
});

test('built-in i18n renders en, zh, de stale messages and honors overrides', async () => {
  const remote = '<meta name="page-ver" content="v2"><meta name="machine-hash" content="h2">';
  const en = makeEnv({ lang: 'en-US', metas: { 'page-ver': 'v1', 'machine-hash': 'h1' }, fetchHtml: remote });
  const zh = makeEnv({ lang: 'zh-CN', metas: { 'page-ver': 'v1', 'machine-hash': 'h1' }, fetchHtml: remote });
  const de = makeEnv({ lang: 'de-DE', metas: { 'page-ver': 'v1', 'machine-hash': 'h1' }, fetchHtml: remote });
  const custom = makeEnv({
    lang: 'en',
    config: { messages: { staleMessage: 'CUSTOM:{detail}' } },
    metas: { 'page-ver': 'v1', 'machine-hash': 'h1' },
    fetchHtml: remote,
  });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(en.bar().text, 'Viewing a cached page (content, shell); click refresh to update');
  assert.equal(zh.bar().text, '当前查看的是旧页面（内容、非内容），点击右侧按钮刷新');
  assert.equal(de.bar().text, 'Zwischengespeicherte Seite (Inhalt, Layout); zum Aktualisieren rechts klicken');
  assert.equal(custom.bar().text, 'CUSTOM: (content, shell)');
});

test('staleCheck can be disabled or allow missing meta tags', async () => {
  const disabledCfg = makeEnv({ config: { staleCheck: { enabled: false } } });
  assert.equal(disabledCfg.win.__staleCheck, undefined);

  const disabledAttr = makeEnv({ staleOff: true });
  assert.equal(disabledAttr.win.__staleCheck, undefined);

  const noMeta = makeEnv({
    config: { staleCheck: { missingMetaIsStale: false } },
    metas: {},
    fetchHtml: '<html></html>',
  });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(noMeta.bar().hidden, true);
});

function makeStaleEnv({ pathname = '/docs/', slashOwner = '', toolPathPattern = null, jsVerSelector, localJsSrc = '', remoteHtml = '', spaOk = true } = {}) {
  let spaCalls = 0;
  let reloaded = 0;
  const noop = () => {};
  let barHidden = true;
  let barText = '';
  const staleBar = {
    get hidden() { return barHidden; },
    set hidden(v) { barHidden = v; },
    querySelector: (s) => (s === '.stale-top-indicator__text'
      ? { set textContent(v) { barText = v; }, get textContent() { return barText; } }
      : null),
  };
  let clickRefresh = null;
  const refreshBtn = {
    classList: { add: noop, remove: noop },
    addEventListener: (ev, fn) => { if (ev === 'click') clickRefresh = fn; },
  };
  const docEl = {
    lang: 'en',
    style: { setProperty: noop, removeProperty: noop, getPropertyValue: () => '' },
    setAttribute: noop,
    getAttribute: (k) => (k === 'data-theme' ? 'light' : ''),
    classList: { toggle: noop, add: noop, remove: noop, contains: () => false },
  };
  const doc = {
    documentElement: docEl,
    body: {
      classList: docEl.classList,
      style: docEl.style,
      getAttribute: (k) => (k === 'data-slash-owner' ? slashOwner : ''),
      addEventListener: noop,
    },
    readyState: 'complete',
    visibilityState: 'visible',
    activeElement: null,
    getElementById: (id) => (id === 'stale-page-indicator' ? staleBar : (id === 'stale-refresh-btn' ? refreshBtn : null)),
    querySelector: (s) => {
      if (s === 'meta[name="page-ver"]') return { getAttribute: () => 'v1' };
      if (s === 'meta[name="machine-hash"]') return { getAttribute: () => 'h1' };
      if (jsVerSelector && s === jsVerSelector && localJsSrc) return { getAttribute: () => localJsSrc };
      return null;
    },
    querySelectorAll: () => [],
    addEventListener: noop,
  };
  const win = {
    SHIRONE_READER_CONFIG: {
      lang: 'en',
      staleCheck: {
        ...(jsVerSelector ? { jsVerSelector } : {}),
        ...(toolPathPattern ? { toolPathPattern } : {}),
      },
    },
    innerWidth: 1280,
    scrollY: 0,
    pageYOffset: 0,
    location: { pathname, search: '', hash: '', reload: () => { reloaded++; } },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    matchMedia: () => ({ matches: false, addEventListener: noop }),
    getComputedStyle: () => ({ getPropertyValue: () => '', backgroundColor: 'rgb(255, 255, 255)' }),
    requestAnimationFrame: (fn) => fn(),
    setTimeout: (fn) => { fn(); return 0; },
    clearTimeout: noop,
    fetch: async () => ({ ok: true, text: async () => remoteHtml }),
    scrollTo: noop,
    addEventListener: noop,
    __spaApplyHtml: () => { spaCalls++; return Promise.resolve(spaOk); },
    document: doc,
  };
  win.window = win;
  const ctx = vm.createContext({
    ...win,
    navigator: { clipboard: { writeText: async () => {} } },
    Set, Array, Math, Number, String, Boolean, Object, Promise, Date, RegExp,
    console: { error: noop, warn: noop, log: noop },
  });
  vm.runInContext(JS, ctx);
  return { win, bar: () => ({ hidden: barHidden, text: barText }), stats: () => ({ spaCalls, reloaded }), clickRefresh: () => clickRefresh?.() };
}

test('readVersionFromHtml honors custom jsVerSelector and ignores unrelated scripts', async () => {
  const customSel = 'script[src*="custom-entry.js?v="]';
  const matched = makeStaleEnv({
    jsVerSelector: customSel,
    localJsSrc: './assets/custom-entry.js?v=1',
    remoteHtml: "<meta name=\"page-ver\" content=\"v1\"><meta name=\"machine-hash\" content=\"h1\"><script defer src='./assets/custom-entry.js?v=2'></script>",
  });
  const ignored = makeStaleEnv({
    jsVerSelector: customSel,
    localJsSrc: './assets/custom-entry.js?v=1',
    remoteHtml: '<meta name="page-ver" content="v1"><meta name="machine-hash" content="h1"><script src="./assets/app.js?v=999"></script>',
  });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(matched.bar().text, 'Viewing a cached page (script); click refresh to update');
  assert.equal(ignored.bar().hidden, true);
});

test('tool pages hard-reload on content change while article pages apply SPA update', async () => {
  const remoteContent = '<meta name="page-ver" content="v2"><meta name="machine-hash" content="h1">';
  const remoteShell = '<meta name="page-ver" content="v1"><meta name="machine-hash" content="h2">';

  const byAttr = makeStaleEnv({ slashOwner: 'tool', remoteHtml: remoteContent });
  const byPath = makeStaleEnv({ pathname: '/site/tool/qsearch/', remoteHtml: remoteContent });
  const byPattern = makeStaleEnv({ pathname: '/apps/demo/', toolPathPattern: '^/apps/', remoteHtml: remoteContent });
  const toolShellOnly = makeStaleEnv({ slashOwner: 'tool', remoteHtml: remoteShell });
  const article = makeStaleEnv({ pathname: '/notes/ch1/', remoteHtml: remoteContent });
  await new Promise((r) => setTimeout(r, 0));

  for (const env of [byAttr, byPath, byPattern]) {
    assert.equal(env.bar().hidden, false);
    assert.equal(env.stats().spaCalls, 0);
    env.clickRefresh();
    assert.equal(env.stats().reloaded, 1);
  }
  assert.equal(toolShellOnly.stats().spaCalls, 1);
  assert.equal(toolShellOnly.stats().reloaded, 0);

  article.clickRefresh();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(article.stats().spaCalls, 1);
  assert.equal(article.stats().reloaded, 0);
});
