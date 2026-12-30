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

function renderPaletteControls() {
  const swatches = DEFAULT_SWATCHES.map(
    (s) => `<button class="palette-swatch-item" type="button" data-hue="${s.hue}">`
      + `<span class="palette-swatch-dot" style="background:hsl(${s.hue},75%,45%)"></span>`
      + `<span class="palette-swatch-name">${escapeHtml(s.name)}</span></button>`,
  ).join("");
  return `<button id="palette-toggle" class="m3-icon-btn" type="button" aria-label="Theme settings" aria-expanded="false" aria-controls="palette-popover">Aa</button>`
    + `<div id="palette-popover" class="palette-popover" role="dialog" aria-label="Theme settings">`
    + `<div class="palette-header"><span class="palette-title">Theme</span>`
    + `<button id="palette-reset-btn" class="palette-reset-btn" type="button" aria-label="Reset theme">Reset</button></div>`
    + `<div class="palette-mode-row"><span class="palette-mode-label">Mode</span>`
    + `<div class="palette-mode-switch">`
    + `<button class="palette-mode-btn" type="button" data-theme-set="light" aria-pressed="false">Light</button>`
    + `<button class="palette-mode-btn" type="button" data-theme-set="dark" aria-pressed="false">Dark</button>`
    + `</div></div>`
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
  const attrs = { ...(options.bodyAttrs || {}) };
  if (options.bodyClass) attrs.class = options.bodyClass;
  const owner = options.slashOwner !== undefined
    ? options.slashOwner
    : (options.mode === "tool" ? "tool" : undefined);
  if (owner) attrs["data-slash-owner"] = owner;
  return attrs;
}

function renderHeadTags(options) {
  const metaNames = {
    pageVer: options.staleMetaNames?.pageVer || "page-ver",
    machineHash: options.staleMetaNames?.machineHash || "machine-hash",
  };
  const parts = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(options.title)}</title>`,
  ];
  if (options.description) parts.push(`<meta name="description" content="${escapeHtml(options.description)}">`);
  if (options.pageVer) parts.push(`<meta name="${escapeHtml(metaNames.pageVer)}" content="${escapeHtml(options.pageVer)}">`);
  if (options.machineHash) parts.push(`<meta name="${escapeHtml(metaNames.machineHash)}" content="${escapeHtml(options.machineHash)}">`);
  for (const href of (options.stylesheets || [])) {
    parts.push(`<link rel="stylesheet" href="${escapeHtml(href)}">`);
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
  const navMarkup = options.navHtml !== undefined ? options.navHtml : renderNav(options.nav);
  const crumbsMarkup = renderBreadcrumbs(options.breadcrumbs);
  const staleHtml = options.includeStaleIndicator === false ? "" : renderStaleIndicator();
  const paletteHtml = options.includePalette === false ? "" : renderPaletteControls();
  const tocMarkup = options.tocHtml ? `<aside class="m3-toc">${options.tocHtml}</aside>` : "";
  const footerMarkup = options.footerHtml ? `<footer class="site-footer">${options.footerHtml}</footer>` : "";
  const configScript = options.readerConfig
    ? `<script>window.SHIRONE_READER_CONFIG = ${serializeJsonForScript(options.readerConfig)};</script>`
    : "";
  const dataScripts = renderDataScripts(options.data);
  const scriptsMarkup = (options.scripts || []).map(renderScriptTag).join("\n  ");
  const trailing = [configScript, dataScripts, scriptsMarkup, options.bodyHtml || ""].filter(Boolean).join("\n  ");

  return `<!doctype html>
<html${formatAttrs(htmlAttrs)}>
<head>
  ${renderHeadTags(options)}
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
        <div class="top-bar-right">${staleHtml}${paletteHtml}</div>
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
  ${trailing}
</body>
</html>
`;
}

export function renderToolShell(options) {
  return renderShell({ ...options, mode: "tool" });
}
