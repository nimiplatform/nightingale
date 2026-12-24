> **Independent Nimi adaptation** of [rzru/nightingale](https://github.com/rzru/nightingale)
>
> Nimi maintains this unofficial fork. No upstream endorsement is implied. [Report issues with this version to Nimi](https://github.com/nimiplatform/nimi/issues).
>
> Upstream maintainers are welcome to take over the integration. We honor requests to remove it even when the license allows continued use. [Adaptation policy](https://github.com/nimiplatform/nimi/blob/main/OPEN_SOURCE_ADAPTATIONS.md) · [ecosystem@nimi.ai](mailto:ecosystem@nimi.ai)

# Nightingale (Nimi App Adaptation)

Local-first home karaoke stage adapted from the open-source [Nightingale](https://github.com/rzru/nightingale) project for the Nimi App v2 (`managed-web` + `web`) contract.

## Upstream Provenance

- **Upstream repository:** https://github.com/rzru/nightingale
- **Baseline commit:** `d45328c` (`v1.5.0`)
- **License:** GPL-3.0-or-later — preserved verbatim in [LICENSE](./LICENSE).

Heavy upstream Rust/Tauri/Python/Demucs/FFmpeg server components were pruned in favor of a fast, self-contained TypeScript + React + Vite + Web Audio karaoke stage that runs 100% locally in both Desktop (`managed-web`) and Hosted Web (`web`) carriers with an optional on-demand Nimi AI Vocal Coach (`vocal_coach`) and `io.github.nimiplatform.nightingale.songbook.v1` integration provider.

## Development

```bash
pnpm install
pnpm exec nimi-app sync
pnpm run dev:web        # http://127.0.0.1:4515
pnpm test               # Vitest suite
pnpm exec tsc --noEmit  # Typecheck
pnpm run build          # Desktop managed-web bundle (dist/renderer)
pnpm run build:web      # Web carrier bundle (dist-web)
pnpm exec nimi-app check --json
pnpm exec nimi-app pack --target desktop-universal --json
```
