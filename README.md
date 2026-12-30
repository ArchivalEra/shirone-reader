# shirone-reader

Framework-agnostic, zero-dependency Material 3 Expressive (M3E) reader theme (`CSS` + `JS`) with built-in `en` / `zh` / `de` i18n and configurable stale-page detection.

Licensed under [MIT](LICENSE).

## Install with pnpm (no npmjs registry required)

```bash
pnpm add github:ArchivalEra/shirone-reader#<commit-sha-or-tag>
```

## Exports

| Subpath | File | Purpose |
|---|---|---|
| `shirone-reader/css` | `src/shirone-reader.css` | Core M3E tokens, dynamic hue, light/dark mode, drawer, ripple, palette, typography, disclosures, responsive tables, stale indicator, footer |
| `shirone-reader/math.css` | `src/math.css` | Optional KaTeX & formula scroll container styles |
| `shirone-reader/glossary.css` | `src/glossary.css` | Optional symbol glossary highlight & popover styles (`a.sym-gloss`, `.katex [data-term]`, `.sym-gloss-pop`) |
| `shirone-reader/js` | `src/shirone-reader.js` | Interactive reader runtime (IIFE, zero runtime dependencies) |

## Configuration (`window.SHIRONE_READER_CONFIG`)

Define before loading `shirone-reader.js` (all fields optional):

```html
<script>
  window.SHIRONE_READER_CONFIG = {
    lang: "zh", // auto-detected from <html lang="...">; built-in: en, zh, de
    messages: {
      // optional overrides for any built-in UI string:
      // expandAll, collapseAll, copied, copyFailed,
      // moduleContent, moduleShell, moduleJs, staleMessage
    },
    staleCheck: {
      enabled: true, // or set <html data-stale-check="off">
      missingMetaIsStale: true,
      pageVerMeta: "page-ver",
      machineHashMeta: "machine-hash",
      jsVerSelector: 'script[src*="assets/app.js?v="]',
      toolPathPattern: null, // optional RegExp or string
    },
  };
</script>
<script src="./assets/theme/shirone-reader.js" defer></script>
```

## Required / Optional DOM Hooks

- **Theme**: `data-theme="light|dark"` on `<html>`, `[data-theme-set="light|dark"]` buttons
- **Drawer**: `#m3-drawer`, `#drawer-toggle`, `#drawer-collapse-btn`, `#drawer-backdrop`, `#sidebar-resizer`, `.drawer-nav-group`, `#toggle-all-groups-btn`, `#toggle-all-text`
- **Palette & font**: `#palette-toggle`, `#palette-popover`, `#hue-slider`, `#palette-hue-badge`, `.palette-swatch-item`
- **Copy button**: `.code-fence-wrapper` > `code` + `.copy-btn` (delegated on `document`)
- **Stale check**: `#stale-page-indicator`, `.stale-top-indicator__text`, `#stale-refresh-btn`, `<meta name="page-ver">`, `<meta name="machine-hash">`
- **SPA hooks exposed**: `window.__readerRescan`, `window.__focusAnchorTarget`, `window.__staleCheck`, `window.__staleDiffModules` (consumes optional `window.__spaApplyHtml`)
