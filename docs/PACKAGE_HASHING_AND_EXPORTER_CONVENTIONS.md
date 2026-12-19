# GAM EDU — Canonical Package Hashing & Reproducible Exporter Conventions

**Effective:** `2026-12-17` (Authoring Kit v2.10r2 & Art Studio v1.10)

## 1. Canonical Byte & Line-Ending Convention
To eliminate cross-platform hash drift between Windows (`CRLF` / `\r\n`) and Linux CI (`LF` / `\n`) checkouts:
- **Text, JSON, CSV, and Markdown artifacts:**
  - Encoding: **UTF-8 without BOM**.
  - Line endings: **LF (`\n`)** with a single trailing `\n`.
  - When computing or verifying SHA-256 digests on text/JSON packages (e.g., `docs/art-studio-phase-a-package.json`, `docs/art-studio-phase-a-package-v1.10.json`), normalize `\r\n` to `\n` before hashing (or verify directly in a Linux/LF checkout).
- **Binary archives (`.zip`):**
  - Hashed over **exact raw archive bytes** (no line-ending transformation).
  - Every published Authoring Kit archive is accompanied by a committed `.sha256` sidecar file using standard `sha256sum` format: `<lowercase-64-hex>  <archive-basename>`.

## 2. Reproducible Art Studio v1.10 Exporter
`scripts/art-studio/export-phase-a-package.ts` is version-aware and refuses to overwrite the frozen historical v1.9 package (`docs/art-studio-phase-a-package.json`):

```bash
# Verify 100% source-to-export parity against committed docs/art-studio-phase-a-package-v1.10.json (read-only)
node ./node_modules/tsx/dist/cli.mjs scripts/art-studio/export-phase-a-package.ts --verify-parity
```

## 3. Preserved Historical Packages
- `docs/art-studio-phase-a-package.json` (`art-studio-phase-a/1.9`) — frozen historical reference.
- `docs/art-studio-phase-a-package-v1.10.json` (`art-studio-phase-a/1.10`) — cumulative P2A-087 Option A successor.
- `docs/audit/2026-11-29/GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.9.zip` — frozen historical kit (175 entries).
- `docs/audit/2026-12-17/GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.10.zip` — initial v2.10 kit (180 entries, preserved).
- `docs/audit/2026-12-17/GAM-EDU-Interactive-Lesson-Authoring-Kit-v2.10r2.zip` (+ `.sha256` sidecar) — corrected v2.10 revision closing C-07 documentation blocker B1.
