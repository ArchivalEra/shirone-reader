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

function makePrefsEnv({ shellMode = 'article', slashOwner = '', storage = {}, answers = [], config = {}, lazyLinks = [] } = {}) {
  const noop = () => {};
  const attrs = { 'data-theme': '', 'data-mode': '' };
  const docEl = {
    lang: 'en',
    style: { setProperty: noop, removeProperty: noop, getPropertyValue: () => '' },
    setAttribute: (k, v) => { attrs[k] = String(v); },
    getAttribute: (k) => attrs[k] ?? '',
    removeAttribute: (k) => { delete attrs[k]; },
    classList: { toggle: noop, add: noop, remove: noop, contains: () => false },
  };
  let bodyCollapsed = false;
  const answerBtnAttrs = { 'aria-pressed': 'false' };
  const answerBtn = {
    hidden: true,
    classList: { toggle: noop, add: noop, remove: noop, contains: () => false },
    setAttribute: (k, v) => { answerBtnAttrs[k] = String(v); },
    getAttribute: (k) => answerBtnAttrs[k] ?? '',
    removeAttribute: (k) => { delete answerBtnAttrs[k]; },
    listeners: {},
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
    click() { (this.listeners.click || []).forEach((fn) => fn()); },
  };
  const body = {
    classList: {
      toggle: (c, force) => {
        if (c === 'sidebar-collapsed') bodyCollapsed = force !== undefined ? Boolean(force) : !bodyCollapsed;
        return bodyCollapsed;
      },
      add: (c) => { if (c === 'sidebar-collapsed') bodyCollapsed = true; },
      remove: (c) => { if (c === 'sidebar-collapsed') bodyCollapsed = false; },
      contains: (c) => (c === 'sidebar-collapsed' ? bodyCollapsed : false),
    },
    style: docEl.style,
    getAttribute: (k) => (k === 'data-shell-mode' ? shellMode : (k === 'data-slash-owner' ? slashOwner : '')),
    addEventListener: noop,
  };
  const store = { ...storage };
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const doc = {
    documentElement: docEl,
    body,
    head: { appendChild: noop },
    readyState: 'complete',
    visibilityState: 'visible',
    activeElement: null,
    getElementById: (id) => (id === 'answer-toggle-btn' ? answerBtn : null),
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel === '.article-content details[data-answer]') return answers;
      if (sel === 'link[data-lazy-font][media="print"]') return lazyLinks;
      if (sel === 'link[data-lazy-font]') return lazyLinks;
      return [];
    },
    addEventListener: noop,
  };
  const win = {
    SHIRONE_READER_CONFIG: config,
    innerWidth: 1280,
    scrollY: 0,
    pageYOffset: 0,
    location: { pathname: shellMode === 'tool' ? '/tool/demo/' : '/docs/ch1/', search: '', hash: '', reload: noop },
    localStorage,
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    matchMedia: () => ({ matches: false, addEventListener: noop }),
    getComputedStyle: () => ({ getPropertyValue: () => '', backgroundColor: 'rgb(255, 255, 255)' }),
    requestAnimationFrame: (fn) => fn(),
    setTimeout: (fn) => { fn(); return 0; },
    clearTimeout: noop,
    scrollTo: noop,
    addEventListener: noop,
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
  return { win, attrs, store, answerBtn, answerBtnAttrs, bodyCollapsed: () => bodyCollapsed };
}

test('CSS paper presets pair data-mode/color-scheme, scope content-visibility to @media screen, and isolate .not-content', () => {
  for (const preset of ['gray', 'green', 'cream', 'dark']) {
    assert.match(CORE_CSS, new RegExp(`\\[data-theme="${preset}"\\]`));
  }
  assert.match(CORE_CSS, /html\[data-mode="light"\][\s\S]*color-scheme:\s*light/);
  assert.match(CORE_CSS, /html\[data-mode="dark"\][\s\S]*color-scheme:\s*dark/);
  assert.match(CORE_CSS, /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-mode="light"\]\)/);
  assert.match(CORE_CSS, /html\[prefs-ready\]\[data-reading-width="wide"\]/);
  assert.match(CORE_CSS, /html\[prefs-ready\]\[data-hide-sidebar="1"\]/);
  assert.match(CORE_CSS, /html\[prefs-ready\]\[data-hide-toc="1"\]/);
  assert.match(CORE_CSS, /body\[data-shell-mode="tool"\]\[data-tool-layout="fullscreen"\]/);
  assert.match(CORE_CSS, /:not\(\.not-content,\s*\.not-content \*\)/);
  assert.match(CORE_CSS, /@media \(prefers-reduced-motion: no-preference\)\s*\{\s*@view-transition\s*\{\s*navigation:\s*auto;\s*\}\s*\}/);
  assert.match(CORE_CSS, /\.m3-top-app-bar\s*\{[\s\S]*view-transition-name:\s*site-topbar;/);

  // content-visibility: auto must ONLY appear inside @media screen
  const screenIdx = CORE_CSS.indexOf('@media screen {');
  const cvIdx = CORE_CSS.indexOf('content-visibility: auto');
  assert.ok(screenIdx >= 0 && cvIdx > screenIdx);
  assert.equal(CORE_CSS.indexOf('content-visibility: auto', cvIdx + 1), -1);
});

test('theme/hue/font-size share site-wide keys while layout prefs stay mode-scoped with prefs-ready gating', () => {
  const shared = {
    'shirone:theme': 'cream',
    'shirone:theme-hue': '155',
    'shirone:font-size': '18',
    'shirone:article:reading-width': 'wide',
    'shirone:article:hide-sidebar': '1',
    'shirone:article:hide-toc': '1',
  };
  const art = makePrefsEnv({ shellMode: 'article', storage: shared });
  assert.equal(art.attrs['data-theme'], 'cream');
  assert.equal(art.attrs['data-mode'], 'light');
  assert.equal(art.attrs['data-reading-width'], 'wide');
  assert.equal(art.attrs['data-hide-sidebar'], '1');
  assert.equal(art.attrs['data-hide-toc'], '1');
  assert.equal(art.attrs['prefs-ready'], '');
  assert.equal(art.win.__readerPrefs.key('theme'), 'shirone:theme');
  assert.equal(art.win.__readerPrefs.key('reading-width'), 'shirone:article:reading-width');

  art.win.__readerPrefs.setTheme('green');
  assert.equal(art.attrs['data-theme'], 'green');
  assert.equal(art.attrs['data-mode'], 'light');
  assert.equal(art.store['shirone:theme'], 'green');

  // Tool mode shares theme/hue/font-size across MPA navigation but stays isolated from article layout prefs
  const tool = makePrefsEnv({ shellMode: 'tool', storage: art.store });
  assert.equal(tool.attrs['data-theme'], 'green');
  assert.equal(tool.attrs['data-mode'], 'light');
  assert.equal(tool.win.__readerPrefs.get('theme-hue', 'theme-hue'), '155');
  assert.equal(tool.win.__readerPrefs.get('font-size', 'site-font-size'), '18');
  assert.equal(tool.attrs['data-reading-width'], undefined);
  assert.equal(tool.attrs['data-hide-sidebar'], undefined);
  assert.equal(tool.attrs['data-hide-toc'], undefined);
  assert.equal(tool.attrs['prefs-ready'], '');
  assert.equal(tool.win.__readerPrefs.key('sidebar-width'), 'shirone:tool:sidebar-width');

  tool.win.__readerPrefs.setTheme('gray');
  assert.equal(tool.attrs['data-theme'], 'gray');
  assert.equal(tool.attrs['data-mode'], 'light');
  assert.equal(tool.store['shirone:theme'], 'gray');

  // Legacy key fallback works in tool mode too without clobbering site-wide keys until written
  const legacyTool = makePrefsEnv({
    shellMode: 'tool',
    storage: { theme: 'dark', 'theme-hue': '155', 'site-font-size': '19' },
  });
  assert.equal(legacyTool.attrs['data-theme'], 'dark');
  assert.equal(legacyTool.attrs['data-mode'], 'dark');
  assert.equal(legacyTool.win.__readerPrefs.get('theme-hue', 'theme-hue'), '155');
  assert.equal(legacyTool.win.__readerPrefs.get('font-size', 'site-font-size'), '19');
  legacyTool.win.__readerPrefs.setTheme('cream');
  assert.equal(legacyTool.store['shirone:theme'], 'cream');
  assert.equal(legacyTool.store.theme, 'dark');
});

test('cross-tab storage event syncs shared theme without writing back', () => {
  const noop = () => {};
  const attrs = {};
  const winListeners = {};
  const store = { 'shirone:theme': 'light' };
  let writes = 0;
  const docEl = {
    lang: 'en',
    style: { setProperty: noop, removeProperty: noop, getPropertyValue: () => '' },
    setAttribute: (k, v) => { attrs[k] = String(v); },
    getAttribute: (k) => attrs[k] ?? '',
    removeAttribute: (k) => { delete attrs[k]; },
    classList: { toggle: noop, add: noop, remove: noop, contains: () => false },
  };
  const doc = {
    documentElement: docEl,
    body: { classList: docEl.classList, style: docEl.style, getAttribute: () => 'article', addEventListener: noop },
    head: { appendChild: noop },
    readyState: 'complete',
    visibilityState: 'visible',
    activeElement: null,
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: noop,
  };
  const win = {
    SHIRONE_READER_CONFIG: {},
    innerWidth: 1280,
    scrollY: 0,
    pageYOffset: 0,
    location: { pathname: '/docs/', search: '', hash: '', reload: noop },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: () => { writes++; }, removeItem: noop },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    matchMedia: () => ({ matches: false, addEventListener: noop }),
    getComputedStyle: () => ({ getPropertyValue: () => '', backgroundColor: 'rgb(255, 255, 255)' }),
    requestAnimationFrame: (fn) => fn(),
    setTimeout: (fn) => { fn(); return 0; },
    clearTimeout: noop,
    scrollTo: noop,
    addEventListener: (ev, fn) => { (winListeners[ev] ||= []).push(fn); },
    document: doc,
  };
  win.window = win;
  vm.runInContext(JS, vm.createContext({
    ...win,
    navigator: { clipboard: { writeText: async () => {} } },
    Set, Array, Math, Number, String, Boolean, Object, Promise, Date, RegExp,
    console: { error: noop, warn: noop, log: noop },
  }));
  assert.equal(attrs['data-theme'], 'light');
  store['shirone:theme'] = 'cream';
  (winListeners.storage || []).forEach((fn) => fn({ key: 'shirone:theme', newValue: 'cream' }));
  assert.equal(attrs['data-theme'], 'cream');
  assert.equal(attrs['data-mode'], 'light');
  assert.equal(writes, 0);
});

test('Mode (data-theme-set) and Paper (data-paper-set) buttons stay in sync with no conflicting highlights', () => {
  const mkBtn = (attrName, value, isModeBtn) => {
    const classes = new Set(isModeBtn ? ['palette-mode-btn'] : ['palette-paper-btn']);
    const btnAttrs = { [attrName]: value, 'aria-pressed': 'false' };
    const listeners = {};
    return {
      classList: {
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
        contains: (c) => classes.has(c),
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
      },
      getAttribute: (k) => btnAttrs[k] ?? null,
      setAttribute: (k, v) => { btnAttrs[k] = String(v); },
      addEventListener: (ev, fn) => { (listeners[ev] ||= []).push(fn); },
      click: () => (listeners.click || []).forEach((fn) => fn({ stopPropagation: () => {} })),
      isActive: () => classes.has('active') && btnAttrs['aria-pressed'] === 'true',
    };
  };
  const modeLight = mkBtn('data-theme-set', 'light', true);
  const modeDark = mkBtn('data-theme-set', 'dark', true);
  const paperGray = mkBtn('data-paper-set', 'gray', false);
  const paperGreen = mkBtn('data-paper-set', 'green', false);
  const paperCream = mkBtn('data-paper-set', 'cream', false);
  const paperDark = mkBtn('data-paper-set', 'dark', false);
  const modeBtns = [modeLight, modeDark];
  const paperBtns = [paperGray, paperGreen, paperCream, paperDark];
  const noop = () => {};
  const attrs = {};
  const docEl = {
    lang: 'en',
    style: { setProperty: noop, removeProperty: noop, getPropertyValue: () => '' },
    setAttribute: (k, v) => { attrs[k] = String(v); },
    getAttribute: (k) => attrs[k] ?? '',
    removeAttribute: (k) => { delete attrs[k]; },
    classList: { toggle: noop, add: noop, remove: noop, contains: () => false },
  };
  const doc = {
    documentElement: docEl,
    body: { classList: docEl.classList, style: docEl.style, getAttribute: () => 'article', addEventListener: noop },
    readyState: 'complete',
    visibilityState: 'visible',
    activeElement: null,
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: (sel) => (sel === '[data-theme-set]' ? modeBtns : (sel === '[data-paper-set]' ? paperBtns : [])),
    addEventListener: noop,
  };
  const win = {
    SHIRONE_READER_CONFIG: {},
    innerWidth: 1280,
    scrollY: 0,
    pageYOffset: 0,
    location: { pathname: '/docs/', search: '', hash: '', reload: noop },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    matchMedia: () => ({ matches: false, addEventListener: noop }),
    getComputedStyle: () => ({ getPropertyValue: () => '', backgroundColor: 'rgb(255, 255, 255)' }),
    requestAnimationFrame: (fn) => fn(),
    setTimeout: (fn) => { fn(); return 0; },
    clearTimeout: noop,
    scrollTo: noop,
    addEventListener: noop,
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

  paperCream.click();
  assert.equal(attrs['data-theme'], 'cream');
  assert.equal(attrs['data-mode'], 'light');
  assert.equal(modeLight.isActive(), true);
  assert.equal(modeDark.isActive(), false);
  assert.equal(paperCream.isActive(), true);
  assert.equal(paperGray.isActive(), false);
  assert.equal(paperGreen.isActive(), false);
  assert.equal(paperDark.isActive(), false);

  paperDark.click();
  assert.equal(attrs['data-theme'], 'dark');
  assert.equal(attrs['data-mode'], 'dark');
  assert.equal(modeDark.isActive(), true);
  assert.equal(modeLight.isActive(), false);
  assert.equal(paperDark.isActive(), true);
  assert.equal(paperCream.isActive(), false);

  paperGreen.click();
  assert.equal(attrs['data-theme'], 'green');
  assert.equal(attrs['data-mode'], 'light');
  assert.equal(modeLight.isActive(), true);
  assert.equal(paperGreen.isActive(), true);
  assert.equal(paperDark.isActive(), false);

  modeLight.click();
  assert.equal(attrs['data-theme'], 'light');
  assert.equal(attrs['data-mode'], 'light');
  assert.equal(modeLight.isActive(), true);
  assert.ok(paperBtns.every((b) => !b.isActive()));
});

test('answer toggle button stays hidden without <details data-answer> and toggles all when present; lazy fonts activate on idle', () => {
  const empty = makePrefsEnv({ shellMode: 'article', answers: [] });
  assert.equal(empty.answerBtn.hidden, true);

  const ans1 = { open: false, closest: () => null };
  const ans2 = { open: true, closest: () => null };
  const lazyLink = { media: 'print' };
  const withAns = makePrefsEnv({ shellMode: 'article', answers: [ans1, ans2], lazyLinks: [lazyLink] });
  assert.equal(withAns.answerBtn.hidden, false);
  assert.equal(withAns.answerBtnAttrs['aria-pressed'], 'false');
  withAns.answerBtn.click();
  assert.equal(ans1.open, true);
  assert.equal(ans2.open, true);
  assert.equal(withAns.answerBtnAttrs['aria-pressed'], 'true');
  withAns.answerBtn.click();
  assert.equal(ans1.open, false);
  assert.equal(ans2.open, false);
  assert.equal(lazyLink.media, 'all');
});

test('3-state answer split button switches hidden/collapsed/expanded, updates menuitemradio and html.answers-hidden', () => {
  assert.match(CORE_CSS, /html\.answers-hidden \.article-content details\[data-answer\]:where\(:not\(\.not-content,\s*\.not-content \*\)\)/);

  const mkEl = (initialAttrs = {}) => {
    const classes = new Set();
    const attrs = { ...initialAttrs };
    const listeners = {};
    return {
      hidden: Boolean(initialAttrs.hidden),
      textContent: '',
      classList: {
        toggle: (c, on) => { if (on === undefined) { classes.has(c) ? classes.delete(c) : classes.add(c); } else if (on) classes.add(c); else classes.delete(c); return classes.has(c); },
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      },
      setAttribute: (k, v) => { attrs[k] = String(v); },
      getAttribute: (k) => attrs[k] ?? '',
      removeAttribute: (k) => { delete attrs[k]; },
      addEventListener: (ev, fn) => { (listeners[ev] ||= []).push(fn); },
      click: () => (listeners.click || []).forEach((fn) => fn({ stopPropagation: () => {} })),
      focused: false,
      focus() { this.focused = true; },
    };
  };

  const noop = () => {};
  const docEl = mkEl();
  docEl.lang = 'zh';
  docEl.style = { setProperty: noop, removeProperty: noop, getPropertyValue: () => '' };
  const control = mkEl({ hidden: true });
  const mainBtn = mkEl({ hidden: true, 'aria-pressed': 'false' });
  const countEl = mkEl();
  const menuBtn = mkEl({ 'aria-expanded': 'false' });
  const menu = mkEl({ hidden: true });
  const itemHidden = mkEl({ 'data-answer-state': 'hidden', 'aria-checked': 'false' });
  const itemCollapsed = mkEl({ 'data-answer-state': 'collapsed', 'aria-checked': 'true' });
  const itemExpanded = mkEl({ 'data-answer-state': 'expanded', 'aria-checked': 'false' });
  const menuItems = [itemHidden, itemCollapsed, itemExpanded];
  const ans1 = { open: false, closest: () => null };
  const ans2 = { open: false, closest: () => null };
  const byId = {
    'answer-control': control,
    'answer-toggle-btn': mainBtn,
    'answer-toggle-count': countEl,
    'answer-menu-btn': menuBtn,
    'answer-menu': menu,
  };
  const winListeners = {};
  const doc = {
    documentElement: docEl,
    body: { classList: mkEl().classList, style: { setProperty: noop }, getAttribute: () => 'article', addEventListener: noop },
    head: { appendChild: noop },
    readyState: 'complete',
    visibilityState: 'visible',
    activeElement: null,
    getElementById: (id) => byId[id] || null,
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel === '.article-content details[data-answer]') return [ans1, ans2];
      if (sel === '[data-answer-state]') return menuItems;
      return [];
    },
    addEventListener: noop,
  };
  const win = {
    SHIRONE_READER_CONFIG: { lang: 'zh' },
    innerWidth: 1280,
    scrollY: 0,
    pageYOffset: 0,
    location: { pathname: '/docs/l38/', search: '', hash: '', reload: noop },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    matchMedia: () => ({ matches: false, addEventListener: noop }),
    getComputedStyle: () => ({ getPropertyValue: () => '', backgroundColor: 'rgb(255, 255, 255)' }),
    requestAnimationFrame: (fn) => fn(),
    setTimeout: (fn) => { fn(); return 0; },
    clearTimeout: noop,
    scrollTo: noop,
    addEventListener: (ev, fn) => { (winListeners[ev] ||= []).push(fn); },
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

  assert.equal(control.hidden, false);
  assert.equal(countEl.textContent, '2题');
  assert.equal(control.getAttribute('data-answer-state-current'), 'collapsed');
  assert.equal(itemCollapsed.getAttribute('aria-checked'), 'true');

  // Open dropdown menu and select "hidden"
  menuBtn.click();
  assert.equal(menu.hidden, false);
  assert.equal(menuBtn.getAttribute('aria-expanded'), 'true');
  itemHidden.click();
  assert.equal(menu.hidden, true);
  assert.equal(docEl.classList.contains('answers-hidden'), true);
  assert.equal(ans1.open, false);
  assert.equal(ans2.open, false);
  assert.equal(itemHidden.getAttribute('aria-checked'), 'true');
  assert.equal(itemCollapsed.getAttribute('aria-checked'), 'false');
  assert.equal(itemExpanded.getAttribute('aria-checked'), 'false');

  // Clicking main button from "hidden" switches to "expanded" and clears answers-hidden
  mainBtn.click();
  assert.equal(docEl.classList.contains('answers-hidden'), false);
  assert.equal(ans1.open, true);
  assert.equal(ans2.open, true);
  assert.equal(mainBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(itemExpanded.getAttribute('aria-checked'), 'true');

  // Clicking main button again collapses all
  mainBtn.click();
  assert.equal(ans1.open, false);
  assert.equal(ans2.open, false);
  assert.equal(itemCollapsed.getAttribute('aria-checked'), 'true');

  // Escape closes open menu and returns focus to caret
  menuBtn.click();
  assert.equal(menu.hidden, false);
  (winListeners.keydown || []).forEach((fn) => fn({ key: 'Escape' }));
  assert.equal(menu.hidden, true);
  assert.equal(menuBtn.focused, true);
});

test('tables remove default dark edge shadows, support .t-fit, expose --sr-* tokens, and use zero-specificity :where() defaults', () => {
  assert.ok(!CORE_CSS.includes('rgba(0,0,0,.12)'), 'default table scroll container must not hardcode dark edge shadows');
  assert.match(CORE_CSS, /\.table-scroll-container\.t-fit\s*\{[\s\S]*width:\s*fit-content;[\s\S]*margin-inline:\s*auto;/);
  assert.match(CORE_CSS, /\.table-scroll-container\.t-balanced table[\s\S]*table-layout:\s*fixed;/);
  assert.match(CORE_CSS, /\.table-scroll-container\.has-scroll-hint\s*\{/);
  assert.doesNotMatch(CORE_CSS, /auto-fit|auto-fill/, 'fixed grids avoid 3+1 orphan rows on 4-item controls');

  const tokens = [
    '--sr-table-bg',
    '--sr-table-header-bg',
    '--sr-table-border',
    '--sr-table-radius',
    '--sr-table-font-size',
    '--sr-table-pad-y',
    '--sr-table-pad-x',
    '--sr-table-width',
    '--sr-table-scroll-edge',
    '--sr-blockquote-bg',
    '--sr-blockquote-border',
    '--sr-blockquote-pad-y',
    '--sr-blockquote-pad-x',
    '--sr-blockquote-gap',
    '--sr-code-bg',
    '--sr-code-font-size',
    '--sr-code-pad-y',
    '--sr-code-pad-x',
    '--sr-badge-font-size',
    '--sr-badge-pad-y',
    '--sr-badge-pad-x',
    '--sr-disclosure-gap',
  ];
  for (const tok of tokens) {
    assert.ok(CORE_CSS.includes(`${tok}:`), `missing CSS token ${tok}`);
  }

  for (const tag of ['table', 'th', 'td', 'blockquote', 'pre', 'code']) {
    assert.match(CORE_CSS, new RegExp(`:where\\(\\.article-content ${tag}:not\\(\\.not-content,\\s*\\.not-content \\*\\)\\)`));
  }
});

test('inline .sr-pill and .sr-em primitives use :where(), paper/dark tokens, print fallback, and font split vars', () => {
  for (const tok of ['--sr-font-latin', '--sr-font-cjk', '--sr-pill-bg', '--sr-pill-fg', '--sr-pill-border', '--sr-pill-radius', '--sr-pill-pad', '--sr-pill-size']) {
    assert.ok(CORE_CSS.includes(`${tok}:`), `missing CSS token ${tok}`);
  }
  assert.match(CORE_CSS, /--font-sans:\s*var\(--sr-font-latin\),\s*var\(--sr-font-cjk\)/);
  assert.match(CORE_CSS, /:where\(\.sr-pill\)/);
  for (const v of ['is-tip', 'is-warn', 'is-danger', 'is-accent', 'is-ok', 'is-muted']) {
    assert.match(CORE_CSS, new RegExp(`:where\\(\\.sr-pill\\.${v}\\)`));
  }
  assert.match(CORE_CSS, /:where\(\.sr-em\)/);
  for (const v of ['is-danger', 'is-accent', 'is-warn', 'is-ok', 'is-muted']) {
    assert.match(CORE_CSS, new RegExp(`:where\\(\\.sr-em\\.${v}\\)`));
  }
  assert.match(CORE_CSS, /@media print\s*\{[\s\S]*:where\(\.sr-pill\)[\s\S]*background:\s*#f2f2f2;/);
});

test('initNavGroups syncs localized #toggle-all-text immediately on initial load before any click', () => {
  const runWithGroups = (groups, lang) => {
    const noop = () => {};
    const toggleAllBtn = { addEventListener: noop };
    const toggleAllText = { textContent: 'Expand all' };
    const hueBadge = { textContent: 'Hue 248°' };
    const docEl = {
      lang,
      style: { setProperty: noop, removeProperty: noop, getPropertyValue: () => '' },
      setAttribute: noop,
      getAttribute: () => '',
      removeAttribute: noop,
      classList: { toggle: noop, add: noop, remove: noop, contains: () => false },
    };
    const doc = {
      documentElement: docEl,
      body: { classList: docEl.classList, style: docEl.style, getAttribute: () => 'article', addEventListener: noop },
      head: { appendChild: noop },
      readyState: 'complete',
      visibilityState: 'visible',
      activeElement: null,
      getElementById: (id) => {
        if (id === 'toggle-all-groups-btn') return toggleAllBtn;
        if (id === 'toggle-all-text') return toggleAllText;
        if (id === 'palette-hue-badge') return hueBadge;
        return null;
      },
      querySelector: () => null,
      querySelectorAll: (sel) => (sel === '.drawer-nav-group' ? groups : []),
      addEventListener: noop,
    };
    const win = {
      SHIRONE_READER_CONFIG: { lang },
      innerWidth: 1280,
      scrollY: 0,
      pageYOffset: 0,
      location: { pathname: '/docs/', search: '', hash: '', reload: noop },
      localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
      sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
      matchMedia: () => ({ matches: false, addEventListener: noop }),
      getComputedStyle: () => ({ getPropertyValue: () => '', backgroundColor: 'rgb(255, 255, 255)' }),
      requestAnimationFrame: (fn) => fn(),
      setTimeout: (fn) => { fn(); return 0; },
      clearTimeout: noop,
      scrollTo: noop,
      addEventListener: noop,
      document: doc,
    };
    win.window = win;
    vm.runInContext(JS, vm.createContext({
      ...win,
      navigator: { clipboard: { writeText: async () => {} } },
      Set, Array, Math, Number, String, Boolean, Object, Promise, Date, RegExp,
      console: { error: noop, warn: noop, log: noop },
    }));
    return { toggleAllText: toggleAllText.textContent, hueBadge: hueBadge.textContent };
  };

  const expanded = runWithGroups([{ classList: { contains: (c) => c === 'expanded' } }], 'zh-CN');
  assert.equal(expanded.toggleAllText, '全部收起');
  assert.equal(expanded.hueBadge, '色相 248°');

  const collapsed = runWithGroups([{ classList: { contains: () => false } }], 'zh-CN');
  assert.equal(collapsed.toggleAllText, '全部展开');
});
