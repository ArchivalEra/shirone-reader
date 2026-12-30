```json
{
  "status": "ready-for-human",
  "settling": {
    "kind": "none",
    "first_deliverable": "Decide bridge transport, repo boundary, and minimal DOM/control contract for external browser-extension + local-Node agent integration."
  }
}
```

# 02: External agent bridge (browser extension + local Node)

Decouple AI from the static reader: keep `shirone-reader` zero-AI / zero-network, and connect a local Node agent via a browser extension operating the live page.

## Decisions needed

1. **Transport**: Native Messaging (`stdio`, auto-launched by browser, no port/token) vs. Localhost WebSocket (long-running Node daemon, shared with CLI/MCP; requires token + extension-origin check + MV3 reconnect).
2. **Repo boundary**: `shirone-reader` only ships dual-shell + semantic DOM/control contract; extension and Node daemon live in a separate repo/package?
3. **Minimal page contract**: What read/act hooks should the reader expose (e.g. shell kind, `.not-content` skip, `<details data-answer>` state, MathML/TeX read, anchor jump, theme/mode switch)?
4. **Legacy chat CSS**: Remove or keep the unused `.chat-sessions` / `.chat-dialog` / `body.chat-open` rules in `src/shirone-reader.css`?
5. **Corpus scope**: Defer `/raw/*.md`, `llms*.txt`, static `catalog.js`/`bodies.js`, and `mdx-degrade` out of this repo while the local Node agent can read source files directly?
