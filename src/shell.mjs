// Pure, framework-agnostic HTML shell renderer for shirone-reader (MIT).
// Assembles Markdown-rendered HTML or raw HTML tool fragments into one shared shell.

const ATTR_NAME_RE = /^[a-zA-Z_:][a-zA-Z0-9_.:-]*$/;
const DEFAULT_SWATCHES = [
  { hue: 248, name: "Blue" },
  { hue: 210, name: "Cyan" },
  { hue: 155, name: "Green" },
  { hue: 32, name: "Amber" },
  { hue: 350, name: "Rose" },
  { hue: 280, name: "Violet" },
];
const PAPER_PRESETS = [
  { id: "gray", label: "Gray", swatch: "#eef0f2" },
  { id: "green", label: "Green", swatch: "#e5efe4" },
  { id: "cream", label: "Cream", swatch: "#f5efe2" },
  { id: "dark", label: "Dark", swatch: "#17181c" },
];
const READING_WIDTHS = [
  { id: "default", label: "Default" },
  { id: "wide", label: "Wide" },
  { id: "full", label: "Full" },
];
const GENERAL_PUNCT_START = 0x2000;
const GENERAL_PUNCT_END = 0x206f;
const ANSWER_DETAILS_RE = /<details\b[^>]*\bdata-answer\b/i;

// Default Latin unicode-range explicitly excluding General Punctuation (U+2000-206F)
// so Latin webfonts never hijack CJK quotation marks, em-dashes, or ellipses.
export const LATIN_UNICODE_RANGE =
  "U+0000-00FF, U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, "
  + "U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+2070-20CF, U+2100-218F, "
  + "U+2190-21FF, U+2200-22FF, U+FEFF, U+FFFD";

function formatCodePoint(cp) {
  return cp.toString(16).toUpperCase().padStart(4, "0");
}

function parseUnicodeRangeToken(token) {
  const m = /^U\+([0-9A-Fa-f]{1,6})(?:-([0-9A-Fa-f]{1,6}))?$/.exec(token.trim());
  if (!m) return null;
  const start = parseInt(m[1], 16);
  const end = m[2] ? parseInt(m[2], 16) : start;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return [start, end];
}

function subtractRange(start, end, cutStart, cutEnd) {
  if (end < cutStart || start > cutEnd) return [[start, end]];
  const out = [];
  if (start < cutStart) out.push([start, cutStart - 1]);
  if (end > cutEnd) out.push([cutEnd + 1, end]);
  return out;
}

export function excludeGeneralPunctuationRange(rangeStr) {
  const raw = String(rangeStr || "").trim();
  if (!raw) return LATIN_UNICODE_RANGE;
  const parts = [];
  for (const token of raw.split(",")) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    const parsed = parseUnicodeRangeToken(trimmed);
    if (!parsed) {
      parts.push(trimmed);
      continue;
    }
    for (const [s, e] of subtractRange(parsed[0], parsed[1], GENERAL_PUNCT_START, GENERAL_PUNCT_END)) {
      parts.push(s === e ? `U+${formatCodePoint(s)}` : `U+${formatCodePoint(s)}-${formatCodePoint(e)}`);
    }
  }
  return parts.join(", ");
}

function escapeCssString(value) {
  return String(value ?? "").replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

export function renderFontFaceCss(fonts) {
  if (!Array.isArray(fonts) || fonts.length === 0) return "";
  return fonts.map((font) => {
    if (!font || !font.family || !font.src) {
      throw new TypeError("Font entry must include non-empty family and src");
    }
    const format = font.format ? ` format("${escapeCssString(font.format)}")` : "";
    const weight = font.weight ? `  font-weight: ${font.weight};\n` : "";
    const style = font.style ? `  font-style: ${font.style};\n` : "";
    const display = font.display || "swap";
    const isCjk = font.cjk === true;
    const unicodeRange = isCjk
      ? (font.unicodeRange ? String(font.unicodeRange).trim() : "")
      : excludeGeneralPunctuationRange(font.unicodeRange);
    const rangeLine = unicodeRange ? `  unicode-range: ${unicodeRange};\n` : "";
    return `@font-face {\n`
      + `  font-family: "${escapeCssString(font.family)}";\n`
      + `  src: url("${escapeCssString(font.src)}")${format};\n`
      + weight
      + style
      + `  font-display: ${display};\n`
      + rangeLine
      + `}`;
  }).join("\n");
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function serializeJsonForScript(value) {
  return JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

function formatAttrs(attrs) {
  if (!attrs || typeof attrs !== "object") return "";
  const parts = [];
  for (const [rawName, val] of Object.entries(attrs)) {
    if (!ATTR_NAME_RE.test(rawName)) {
      throw new TypeError(`Invalid HTML attribute name: ${rawName}`);
    }
    if (val === false || val === null || val === undefined) continue;
    if (val === true) parts.push(rawName);
    else parts.push(`${rawName}="${escapeHtml(val)}"`);
  }
  return parts.length ? ` ${parts.join(" ")}` : "";
}

function renderNavNode(node) {
  if (Array.isArray(node.children) && node.children.length > 0) {
    const expanded = node.expanded ? "expanded" : "collapsed";
    const active = node.active ? " active" : "";
    const titleHtml = node.href
      ? `<a href="${escapeHtml(node.href)}" class="drawer-nav-link"><span>${escapeHtml(node.label)}</span></a>`
      : `<span class="drawer-section-title-text">${escapeHtml(node.label)}</span>`;
    const headerCls = node.href ? "nav-group-header" : "nav-group-header nav-header-clickable";
    const nested = node.children.map(renderNavNode).join("");
    return `<li class="drawer-nav-group ${expanded}${active}">`
      + `<div class="${headerCls}">${titleHtml}`
      + `<button class="nav-collapse-btn" type="button" aria-label="Toggle ${escapeHtml(node.label)}">`
      + `<svg class="chevron-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M9 18l6-6-6-6"/></svg>`
      + `</button></div>`
      + `<div class="nav-nested-wrapper"><div class="nav-nested"><ul class="drawer-nav-list">${nested}</ul></div></div>`
      + `</li>`;
  }
  if (node.href) {
    const active = node.active ? " active" : "";
    return `<li class="drawer-nav-item${active}">`
      + `<a href="${escapeHtml(node.href)}" class="drawer-nav-link"><span>${escapeHtml(node.label)}</span></a>`
      + `</li>`;
  }
  return `<li class="drawer-section-title">${escapeHtml(node.label)}</li>`;
}

export function renderNav(nav) {
  if (!Array.isArray(nav) || nav.length === 0) return "";
  return `<ul class="drawer-nav-list">${nav.map(renderNavNode).join("")}</ul>`;
}

export function renderBreadcrumbs(breadcrumbs) {
  if (!Array.isArray(breadcrumbs) || breadcrumbs.length === 0) return "";
  const lastIdx = breadcrumbs.length - 1;
  return breadcrumbs.map((item, idx) => {
    const label = escapeHtml(item.label);
    const sep = idx === lastIdx ? "" : '<span class="m3-breadcrumb-sep" aria-hidden="true">/</span>';
    if (idx === lastIdx || !item.href) {
      const cls = idx === lastIdx ? "current-crumb" : "m3-breadcrumb-plain";
      const cur = idx === lastIdx ? ' aria-current="page"' : "";
      return `<span class="${cls}"${cur}>${label}</span>${sep}`;
    }
    return `<a href="${escapeHtml(item.href)}">${label}</a>${sep}`;
  }).join("");
}

function renderPaletteControls(mode = "article") {
  const swatches = DEFAULT_SWATCHES.map(
    (s) => `<button class="palette-swatch-item" type="button" data-hue="${s.hue}">`
      + `<span class="palette-swatch-dot" style="background:hsl(${s.hue},75%,45%)"></span>`
      + `<span class="palette-swatch-name">${escapeHtml(s.name)}</span></button>`,
  ).join("");
  const papers = PAPER_PRESETS.map(
    (p) => `<button class="palette-paper-btn" type="button" data-paper-set="${p.id}" aria-pressed="false">`
      + `<span class="palette-paper-dot" style="background:${p.swatch}"></span>`
      + `<span>${escapeHtml(p.label)}</span></button>`,
  ).join("");
  const articleLayoutControls = mode === "article"
    ? `<div class="palette-mode-row"><span class="palette-mode-label">Width</span>`
      + `<div class="palette-mode-switch">`
      + READING_WIDTHS.map(
        (w) => `<button class="palette-width-btn" type="button" data-reading-width-set="${w.id}" aria-pressed="false">${escapeHtml(w.label)}</button>`,
      ).join("")
      + `</div></div>`
      + `<div class="palette-layout-row">`
      + `<button class="palette-pref-btn" type="button" data-toggle-pref="hide-sidebar" aria-pressed="false">Hide sidebar</button>`
      + `<button class="palette-pref-btn" type="button" data-toggle-pref="hide-toc" aria-pressed="false">Hide TOC</button>`
      + `</div>`
    : "";
  return `<button id="palette-toggle" class="m3-icon-btn" type="button" aria-label="Theme settings" aria-expanded="false" aria-controls="palette-popover">Aa</button>`
    + `<div id="palette-popover" class="palette-popover" role="dialog" aria-label="Theme settings">`
    + `<div class="palette-header"><span class="palette-title">Theme</span>`
    + `<button id="palette-reset-btn" class="palette-reset-btn" type="button" aria-label="Reset theme">Reset</button></div>`
    + `<div class="palette-mode-row"><span class="palette-mode-label">Mode</span>`
    + `<div class="palette-mode-switch">`
    + `<button class="palette-mode-btn" type="button" data-theme-set="light" aria-pressed="false">Light</button>`
    + `<button class="palette-mode-btn" type="button" data-theme-set="dark" aria-pressed="false">Dark</button>`
    + `</div></div>`
    + `<div class="palette-paper-row"><span class="palette-mode-label">Paper</span>`
    + `<div class="palette-paper-grid">${papers}</div></div>`
    + articleLayoutControls
    + `<div class="palette-current-row"><span id="palette-hue-badge" class="palette-hue-badge">Hue 248°</span>`
    + `<span class="palette-color-dot" aria-hidden="true"></span></div>`
    + `<div class="palette-slider-container"><label class="palette-slider-label" for="hue-slider">Hue</label>`
    + `<input id="hue-slider" class="palette-slider" type="range" min="0" max="359" value="248"></div>`
    + `<div class="palette-swatches-title">Presets</div><div class="palette-swatches-grid">${swatches}</div>`
    + `<button id="palette-random-btn" class="drawer-action-btn" type="button">Random</button>`
    + `<div class="palette-slider-container"><label class="palette-slider-label" for="font-size-slider">Font</label>`
    + `<input id="font-size-slider" class="palette-slider" type="range" min="14" max="25" value="16">`
    + `<span id="font-size-value" class="palette-font-value">16px</span></div>`
    + `<div id="font-sample" class="palette-font-sample">Aa Bb 0123</div>`
    + `</div>`;
}

function renderAnswerToggleSlot(options, mode) {
  if (mode === "tool" || options.includeAnswerToggle === false) return "";
  const hasAnswers = ANSWER_DETAILS_RE.test(options.contentHtml || "");
  if (options.includeAnswerToggle !== true && !hasAnswers) return "";
  const hiddenAttr = hasAnswers ? "" : ' hidden aria-hidden="true"';
  return `<button id="answer-toggle-btn" class="m3-icon-btn answer-toggle-btn" type="button" data-answer-toggle aria-pressed="false" aria-label="Show answers"${hiddenAttr}>`
    + `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`
    + `</button>`;
}

function renderDockSlot(options, mode) {
  if (!options.dockHtml) return "";
  if (mode === "tool") {
    if (options.includeDock !== true) return "";
    return `<div class="reader-dock" data-reader-dock data-tool-dock="true">${options.dockHtml}</div>`;
  }
  if (options.includeDock === false) return "";
  return `<div class="reader-dock" data-reader-dock>${options.dockHtml}</div>`;
}

function renderPrefsBootScript(options, mode) {
  if (options.includePrefsBootScript === false) return "";
  const prefix = String(options.storagePrefix || options.readerConfig?.storagePrefix || "shirone");
  const payload = serializeJsonForScript({ prefix, mode });
  return `<script>(function(){try{var c=${payload},m=c.mode,p=c.prefix+":"+m+":",r=document.documentElement,modes={light:"light",gray:"light",green:"light",cream:"light",dark:"dark"};`
    + `var t=localStorage.getItem(p+"theme")||localStorage.getItem("theme");`
    + `if(!t||!modes[t])t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";`
    + `r.setAttribute("data-theme",t);r.setAttribute("data-mode",modes[t]);`
    + `if(m==="article"){var w=localStorage.getItem(p+"reading-width");if(w==="default"||w==="wide"||w==="full")r.setAttribute("data-reading-width",w);`
    + `var hs=localStorage.getItem(p+"hide-sidebar");if(hs==="1")r.setAttribute("data-hide-sidebar","1");`
    + `var ht=localStorage.getItem(p+"hide-toc");if(ht==="1")r.setAttribute("data-hide-toc","1");}`
    + `}catch(_e){}document.documentElement.setAttribute("prefs-ready","");})();</script>`;
}

function renderStaleIndicator() {
  return `<div id="stale-page-indicator" class="stale-top-indicator" role="status" aria-live="polite" hidden>`
    + `<span class="stale-top-indicator__text"></span>`
    + `<button id="stale-refresh-btn" class="m3-icon-btn stale-top-indicator__btn" type="button" aria-label="Refresh">`
    + `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>`
    + `</button></div>`;
}

function renderScriptTag(entry) {
  if (typeof entry === "string") {
    return `<script src="${escapeHtml(entry)}" defer></script>`;
  }
  if (!entry || typeof entry.src !== "string" || !entry.src) {
    throw new TypeError("Script entry must be a non-empty string or { src }");
  }
  const attrs = {
    src: entry.src,
    type: entry.type,
    crossorigin: entry.crossorigin,
    defer: entry.defer !== false && entry.type !== "module",
  };
  return `<script${formatAttrs(attrs)}></script>`;
}

function renderDataScripts(data) {
  if (!Array.isArray(data) || data.length === 0) return "";
  return data.map((item) => {
    if (!item || typeof item.id !== "string" || !item.id) {
      throw new TypeError("Data entry must include a non-empty string id");
    }
    return `<script id="${escapeHtml(item.id)}" type="application/json">${serializeJsonForScript(item.value)}</script>`;
  }).join("\n  ");
}

function resolveBodyAttrs(options) {
  const mode = options.mode === "tool" ? "tool" : "article";
  const attrs = { ...(options.bodyAttrs || {}) };
  if (options.bodyClass) attrs.class = options.bodyClass;
  attrs["data-shell-mode"] = mode;
  if (mode === "tool" && options.fullscreen === true) {
    attrs["data-tool-layout"] = "fullscreen";
  }
  const owner = options.slashOwner !== undefined
    ? options.slashOwner
    : (mode === "tool" ? "tool" : undefined);
  if (owner) attrs["data-slash-owner"] = owner;
  return attrs;
}

function renderHeadTags(options, mode) {
  const metaNames = {
    pageVer: options.staleMetaNames?.pageVer || "page-ver",
    machineHash: options.staleMetaNames?.machineHash || "machine-hash",
  };
  const parts = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(options.title)}</title>`,
  ];
  const prefsBoot = renderPrefsBootScript(options, mode);
  if (prefsBoot) parts.push(prefsBoot);
  if (options.description) parts.push(`<meta name="description" content="${escapeHtml(options.description)}">`);
  if (options.pageVer) parts.push(`<meta name="${escapeHtml(metaNames.pageVer)}" content="${escapeHtml(options.pageVer)}">`);
  if (options.machineHash) parts.push(`<meta name="${escapeHtml(metaNames.machineHash)}" content="${escapeHtml(options.machineHash)}">`);
  for (const href of (options.stylesheets || [])) {
    parts.push(`<link rel="stylesheet" href="${escapeHtml(href)}">`);
  }
  for (const href of (options.externalFonts || [])) {
    parts.push(`<link rel="stylesheet" href="${escapeHtml(href)}" media="print" data-lazy-font>`);
  }
  if (Array.isArray(options.fonts) && options.fonts.length > 0) {
    parts.push(`<style data-shirone-fonts>${renderFontFaceCss(options.fonts)}</style>`);
  }
  if (options.headHtml) parts.push(options.headHtml);
  return parts.join("\n  ");
}

export function renderShell(options) {
  if (!options || typeof options.title !== "string" || !options.title.trim()) {
    throw new TypeError("renderShell requires a non-empty string title");
  }
  const mode = options.mode === "tool" ? "tool" : "article";
  const lang = options.lang || "en";
  const siteTitle = options.siteTitle || options.title;
  const homeHref = options.siteHomeHref || "./";
  const htmlAttrs = {
    lang,
    "data-stale-check": options.staleCheck === false ? "off" : undefined,
  };
  const bodyAttrs = resolveBodyAttrs({ ...options, mode });
  const crumbsMarkup = renderBreadcrumbs(options.breadcrumbs);
  const staleHtml = options.includeStaleIndicator === false ? "" : renderStaleIndicator();
  const answerToggleHtml = renderAnswerToggleSlot(options, mode);
  const headerActionsHtml = options.headerActionsHtml || "";
  const paletteHtml = options.includePalette === false ? "" : renderPaletteControls(mode);
  const footerMarkup = options.footerHtml ? `<footer class="site-footer">${options.footerHtml}</footer>` : "";
  const dockMarkup = renderDockSlot(options, mode);
  const configScript = options.readerConfig
    ? `<script>window.SHIRONE_READER_CONFIG = ${serializeJsonForScript(options.readerConfig)};</script>`
    : "";
  const dataScripts = renderDataScripts(options.data);
  const scriptsMarkup = (options.scripts || []).map(renderScriptTag).join("\n  ");
  const trailing = [configScript, dataScripts, scriptsMarkup, options.bodyHtml || ""].filter(Boolean).join("\n  ");

  if (mode === "tool" && options.fullscreen === true) {
    const toolHeader = options.includeHeader === false
      ? ""
      : `<header class="m3-top-app-bar tool-top-bar">
        <div class="top-bar-left">
          <a href="${escapeHtml(homeHref)}" class="tool-brand-title">${escapeHtml(siteTitle)}</a>
          <nav class="top-bar-breadcrumbs" aria-label="Breadcrumb">${crumbsMarkup}</nav>
        </div>
        <div class="top-bar-right">${headerActionsHtml}${staleHtml}${paletteHtml}</div>
      </header>`;
    return `<!doctype html>
<html${formatAttrs(htmlAttrs)}>
<head>
  ${renderHeadTags(options, mode)}
</head>
<body${formatAttrs(bodyAttrs)}>
  <div class="site-shell tool-shell">
    <div class="main-column tool-main">
      ${toolHeader}
      <main class="tool-content">${options.contentHtml || ""}</main>
      ${footerMarkup}
    </div>
  </div>
  ${dockMarkup}
  ${trailing}
</body>
</html>
`;
  }

  const navMarkup = options.navHtml !== undefined ? options.navHtml : renderNav(options.nav);
  const tocMarkup = options.tocHtml ? `<aside class="m3-toc">${options.tocHtml}</aside>` : "";

  return `<!doctype html>
<html${formatAttrs(htmlAttrs)}>
<head>
  ${renderHeadTags(options, mode)}
</head>
<body${formatAttrs(bodyAttrs)}>
  <div class="site-shell">
    <aside id="m3-drawer" class="m3-drawer">
      <div class="drawer-header-brand">
        <a href="${escapeHtml(homeHref)}" class="sidebar-brand"><span class="sidebar-brand-text">${escapeHtml(siteTitle)}</span></a>
        <button id="drawer-collapse-btn" class="m3-icon-btn drawer-collapse-btn" type="button" aria-label="Collapse sidebar">×</button>
      </div>
      <div class="drawer-header-toolbar">
        <button id="toggle-all-groups-btn" class="drawer-action-btn" type="button"><span id="toggle-all-text">Expand all</span></button>
      </div>
      <div class="drawer-nav-scroll-area">${navMarkup}</div>
      <div id="sidebar-resizer" class="sidebar-resizer" role="separator" aria-orientation="vertical"></div>
    </aside>
    <div id="drawer-backdrop" class="drawer-backdrop"></div>
    <div class="main-column">
      <header class="m3-top-app-bar">
        <div class="top-bar-left">
          <button id="drawer-toggle" class="m3-icon-btn" type="button" aria-label="Toggle sidebar">☰</button>
          <a href="${escapeHtml(homeHref)}" class="top-bar-mobile-title">${escapeHtml(siteTitle)}</a>
          <nav class="top-bar-breadcrumbs" aria-label="Breadcrumb">${crumbsMarkup}</nav>
        </div>
        <div class="top-bar-right">${headerActionsHtml}${answerToggleHtml}${staleHtml}${paletteHtml}</div>
      </header>
      <div class="layout-container">
        <main class="content-wrapper">
          <div class="article-container">
            <article class="article-content">${options.contentHtml || ""}</article>
            ${footerMarkup}
          </div>
        </main>
        ${tocMarkup}
      </div>
    </div>
  </div>
  ${dockMarkup}
  ${trailing}
</body>
</html>
`;
}

export function renderToolShell(options) {
  return renderShell({ ...options, mode: "tool" });
}

export function renderFullscreenToolShell(options) {
  return renderShell({ ...options, mode: "tool", fullscreen: true });
}
