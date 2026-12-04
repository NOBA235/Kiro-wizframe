<p align="center">
  <img src="./docs/screenshots/wizframe-hero.png" alt="WizFrame — Interactive UI Workbench" width="100%" />
</p>

<h1 align="center">WizFrame</h1>

<p align="center">
  Turn wireframes and specs into playable, rule-driven UIs — fuzz-tested for reachability and exportable as a Next.js app or Agent Skill Pack.
</p>

<p align="center">
  <a href="https://youtu.be/PAvCuVA7ick"><strong>▶ Watch the Demo</strong></a>
  &nbsp;·&nbsp;
  <a href="https://wizframe-workbench.vercel.app/"><strong>Live App</strong></a>
  &nbsp;·&nbsp;
  <a href="https://wizframe-workbench.vercel.app/play">Launch Workbench</a>
  &nbsp;·&nbsp;
  <a href="https://wizframe-workbench.vercel.app/ninety9">NINETY9</a>
  &nbsp;·&nbsp;
  <a href="https://wizframe-workbench.vercel.app/cmos">BIOS // NECROMANCER</a>
</p>

<p align="center">
  <a href="https://github.com/NOBA235/Kiro-wizframe/actions/workflows/ci.yml"><img src="https://github.com/NOBA235/Kiro-wizframe/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
</p>

---

WizFrame runs offline with zero API keys (optional BYO-LLM streaming is supported). It is built on [`@genui-studio/core`](./packages/genui-core) and [`@json-render`](https://github.com/vercel-labs/json-render) `v0.22.0` inside the `GenUI-kit` TypeScript monorepo.

## Demo

<p align="center">
  <a href="https://youtu.be/PAvCuVA7ick">
    <img src="https://img.youtube.com/vi/PAvCuVA7ick/maxresdefault.jpg" alt="Watch the WizFrame demo on YouTube" width="720" />
  </a>
</p>

- **Demo video:** [youtu.be/PAvCuVA7ick](https://youtu.be/PAvCuVA7ick)
- **Live app:** [wizframe-workbench.vercel.app](https://wizframe-workbench.vercel.app/) (no sign-up or API key needed to play)

## Quick Start

Requires Node.js `>= 22.18.0` and `pnpm@9.15.0`.

```bash
git clone https://github.com/NOBA235/Kiro-wizframe.git
cd Kiro-wizframe
pnpm install --frozen-lockfile
pnpm -r build
pnpm dev:hub
```

Open `http://localhost:5175/play` to launch the workbench locally.

---

## Workflow

Out of the box, `/play` loads **Signal Relay Vault** ([`playable-starter.ts`](./apps/studio-hub/src/lib/playable-starter.ts)) — a 14-rule interactive spec demonstrating the full loop:

1. **Author** — Start from Signal Relay Vault, reshape layouts offline with [Pivot Macros](./apps/studio-hub/src/lib/pivot-macros.ts), sketch in the Excalidraw Wireframe Architect (`/preview/product-landing-starter?wireframe=sample`), or stream from a BYO-LLM endpoint.
2. **Play** — Charge the relay 3× (or press `C`), place the Amber and Cyan cells into matching sockets, and open the vault before the 15s timer expires.
3. **Inspect** — Toggle rules live in the Rule Inspector, watch fired edges pulse on the Flow Map, and rewind snapshots with `TimeTravelStateStore`.
4. **Fuzz-test** — Run **Verify Winnability** (300 randomized `fast-check` runs) to check `win` / `lose` reachability, catch dead rules, and auto-replay the shortest winning trace.
5. **Export** — Download the verified blueprint as either a runnable app or a coding-agent contract pack:

| Format | Output | Contents |
| :--- | :--- | :--- |
| **Next.js 15 Starter** | `<slug>-nextjs.zip` | Self-contained App Router project with Zod catalog, components, `wireframe.spec.json`, and `<SafeGenUIRenderer>`. |
| **Agent Skill Pack** | `<slug>-skill-pack.zip` | `SKILL.md`, `AGENTS.md`, `.kiro/specs/<slug>/`, `.cursor/rules/genui-spec.mdc`, Excalidraw source, and `contracts/invariants.pbt.test.ts`. |

Verify an unpacked Skill Pack locally:

```bash
# Bundled reference model passes
GENUI_DRIVER_TARGET=reference npx vitest run contracts/invariants.pbt.test.ts

# Production target fails until your implementation is wired
npx vitest run contracts/invariants.pbt.test.ts
```

---

## Featured Applications

All four MIT-licensed apps run on the same [`@genui-studio/core`](./packages/genui-core) verified catalog, DAG sanitizer, time-travel store, and `<SafeGenUIRenderer>` pipeline.

| [**AFTERDARK 2.0**](https://wizframe-workbench.vercel.app/preview/afterdark-horror) | [**NINETY9**](https://wizframe-workbench.vercel.app/preview/ninety9-archive) |
| :---: | :---: |
| ![AFTERDARK 2.0 demo](./docs/screenshots/afterdark_demo.gif) | ![NINETY9](./docs/screenshots/app-ninety9.png) |
| 3D WebGL haunted cemetery (`Three.js` / `@react-three/fiber`) with 5 zones, procedural Web Audio, and a daylight Swiss-editorial breaker. | 1997 5-tone monochrome archive indexing 34 dossiers across 12 sectors, with CRT scanlines, 99.4 MHz transmitter, and 3 canvas games. |

| [**BIOS // NECROMANCER**](https://wizframe-workbench.vercel.app/preview/cmos-cloud-bios) | [**CHIMERA // LAB**](https://wizframe-workbench.vercel.app/preview/neuro-chimera-synth) |
| :---: | :---: |
| ![BIOS // NECROMANCER](./docs/screenshots/app-cmos-bios.png) | ![CHIMERA // LAB](./docs/screenshots/app-chimera-lab.png) |
| 1994 Award CMOS interface paired with a 3D motherboard twin that compiles deterministic `docker-compose.yml`, `vercel.json`, and `main.tf`. | Physarum slime-mould query simulator paired with a deterministic SQL parser, EXPLAIN cost planner, and index recommendations. |

Two standalone apps in `apps/` also mount directly on `@genui-studio/core` + `@genui-studio/templates` without depending on `apps/studio-hub`:
- **NINETY9** — [`apps/ninety9-archive/src/App.tsx`](./apps/ninety9-archive/src/App.tsx) (`pnpm dev:ninety9`)
- **BIOS // NECROMANCER** — [`apps/cmos-cloud-bios/src/App.tsx`](./apps/cmos-cloud-bios/src/App.tsx) (`pnpm dev:cmos`)

Additional starter blueprints in [`packages/templates`](./packages/templates): `product-landing-starter` and `saas-dashboard-starter`.

---

## Verification & Guardrails

Engineering invariants live in [`.kiro/`](./.kiro) and run on every push in [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) (Node 24):

```bash
node scripts/check-workspace-scripts.mjs && pnpm -r build && pnpm -r typecheck && pnpm -r lint && pnpm -r test
node .kiro/hooks/scripts/catalog-audit.mjs
node .kiro/hooks/scripts/run-pbt-suite.mjs
node apps/studio-hub/scripts/audit-wireframe-compiler.mjs
```

- **Tested offline (23 files, 163 tests):** interaction engine, 32-step circuit breaker, time-travel store, `fast-check` playtest fuzzing, DOM gameplay to `win`, unpacked Skill Pack & Next.js exports, SSE stream parsing + rollback, offline Excalidraw compilation, and SSR hydration parity (including the [`SafeElementInvoker`](./packages/genui-core/src/boundary/safe-renderer.tsx) fiber fix locked by [`safe-renderer-dom.test.tsx`](./packages/genui-core/src/__tests__/safe-renderer-dom.test.tsx)).
- **Scope boundaries:** Live BYO-LLM network calls require user credentials and are not run in CI (stream handling is tested with chunked `ReadableStream` doubles). Custom catalog components are trusted app code and are not sandboxed. See [`SUBMISSION.md`](./SUBMISSION.md) for full details.

---

<details>
<summary><strong>Developer Reference</strong> — CLI, Optional BYO-LLM, Workspace Packages & Safety Bounds</summary>

### CLI (`genui-studio`)

```bash
npx genui-studio list
npx genui-studio validate ./path/to/spec.json
npx genui-studio fuzz ./contracts/wireframe.spec.json --runs=100 --seed=42 --require-outcome=win
npx genui-studio export-skill saas-dashboard-starter --out ./skill-pack.zip
npx genui-studio export saas-dashboard-starter --out ./starter.zip
```

### LLM Authoring (Quick Vibe & Master Prompt)

Freeform prompts stream through a server-side proxy ([`server/architect-proxy.ts`](./apps/studio-hub/server/architect-proxy.ts), `POST /api/architect/stream`) that adds your `GENUI_LLM_API_KEY`. The key stays on the server and never reaches the browser. Visitors don't need a key of their own.

- **Local:** put `GENUI_LLM_API_KEY` in `.env` or `.env.local` (see [`.env.example`](./.env.example)) and restart `pnpm dev:hub` or `vite preview`.
- **Vercel:** add `GENUI_LLM_API_KEY` (and optionally `GENUI_LLM_MODEL` / `GENUI_LLM_BASE_URL`) in the project's Environment Variables and redeploy. The functions in [`apps/studio-hub/api/architect/`](./apps/studio-hub/api/architect) serve the same proxy.

The deployed proxy spends your key for every visitor. It uses the server's model, caps output tokens, rejects other origins, and limits each IP to `GENUI_LLM_RATE_LIMIT` requests per 10 minutes (default 20). Also set a spend limit on the key itself.

Users can still choose **Use my own key instead** in Model settings. [`llm-architect.ts`](./apps/studio-hub/src/lib/llm-architect.ts) supports OpenAI-compatible endpoints (OpenAI, OpenRouter, Yantra AI `https://api.aitklabs.in/v1`, Ollama `http://localhost:11434/v1`) and Google Gemini SSE, with snapshot rollback on error.

### Offline Excalidraw Compiler

Open `/preview/product-landing-starter?wireframe=sample` to draw catalog-backed blocks and arrows. [`compileExcalidrawToGenUI`](./apps/studio-hub/src/lib/excalidraw-compiler.ts) compiles deterministically with zero network or LLM calls (enforced by [`audit-wireframe-compiler.mjs`](./apps/studio-hub/scripts/audit-wireframe-compiler.mjs)).

### Workspace Packages

| Workspace | Package | Role |
| :--- | :--- | :--- |
| [`packages/genui-core`](./packages/genui-core) | `@genui-studio/core` | Zod catalogs, DAG sanitizer, JSONL stream compiler, `TimeTravelStateStore`, rule engine, `<SafeGenUIRenderer>`, and `fast-check` fuzzer. |
| [`packages/templates`](./packages/templates) | `@genui-studio/templates` | Skill Pack & Next.js `.zip` exporters, `@scope` CSS isolation, and starter/featured templates. |
| [`packages/genui-cli`](./packages/genui-cli) | `genui-studio` | CLI for `validate`, `fuzz`, `export-skill`, `export`, `add`, and `list`. |
| [`apps/studio-hub`](./apps/studio-hub) | `@genui-studio/studio-hub` | WizFrame web app (`/`, `/play`, `/preview/:slug`, and `/api/architect/*` dev proxy). |
| [`apps/ninety9-archive`](./apps/ninety9-archive) | `@genui-studio/app-ninety9-archive` | Standalone NINETY9 app on `@genui-studio/core`. |
| [`apps/cmos-cloud-bios`](./apps/cmos-cloud-bios) | `@genui-studio/app-cmos-cloud-bios` | Standalone BIOS // NECROMANCER app on `@genui-studio/core`. |

### Runtime Safety Bounds & Deployment

- **Bounds:** DAG cycle severance, max 64 rules, 16 guards/effects per rule, tree depth 6, 32 transitions per step, prototype-pollution key rejection, unsafe URI blocking, per-element error boundaries, and `.env*` exclusion from `.zip` exports.
- **Deployment:** Multi-service [`vercel.json`](./vercel.json) (`studio-hub` on `/`, `ninety-nine-archive` on `/ninety9`, `cmos-cloud-bios` on `/cmos`), [`netlify.toml`](./netlify.toml), and MIT [`LICENSE`](./LICENSE).

</details>
