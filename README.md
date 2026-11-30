# DocuFlow

A high-performance PDF viewer built for large documents. DocuFlow uses PDF.js for PDF interpretation, canvas rendering for page rasterization, a selectable PDF.js text layer, and windowed virtualization to keep the browser's physical scroll range bounded while navigating very large documents.

## Features

- Virtualized continuous-page rendering with a bounded render scheduler.
- Segmented logical scrolling for documents beyond browser scroll-height limits.
- Canvas rendering with selectable, copyable PDF text.
- Direct page navigation, previous/next controls, logical scrollbar and keyboard shortcuts.
- Render cancellation, document replacement, password-protected PDFs and resource cleanup.
- Compact live performance HUD with detailed metrics in its diagnostics popover.

## Performance testing

DocuFlow's benchmark process evolved from page-count-only fixture checks into repeatable, mixed-content browser workloads and large-file stress tests.

### Deterministic benchmark fixtures

`scripts/generate-fixtures.mjs` creates deterministic PDFs with a fixed seed (`1337` by default). Pages rotate through five workload types:

- Text: glyph layout and text-layer work.
- Vector: path and shape rasterization.
- Table: grid geometry and dense text.
- Image: image decoding and rasterization.
- Mixed: text, vectors, tables and images together.

The generator reuses shared image resources and periodically adds unique images. It writes a `manifest.json` containing each fixture's byte size, SHA-256 digest, page count and content composition.

Generate the standard fixture set:

```sh
pnpm benchmark:fixtures
```

Generate the exact page-count set used for the current Chromium comparison:

```sh
pnpm benchmark:fixtures --counts 1000,2000,5000
```

Fixtures are written to `benchmark-fixtures/`, which is ignored by Git.

### Browser benchmark method

The Playwright benchmark runs in Chromium with a standardized device scale factor of 1. It loads a generated PDF, waits for the first page paint, then performs a ten-second automated forward-and-back scroll workload.

Each run records:

- `requestAnimationFrame` callback cadence and callback-interval P50/P95.
- Long-task count and longest long task.
- Document-ready and first-page-paint time.
- Page acquisition, render setup, PDF.js render, scheduler wait, render execution and total render-request P95.
- Final rendered-page count, canvas backing-store memory, active renders and queued renders.

The callback cadence is reported as **rAF callbacks per second**. Run the benchmark with:

```sh
pnpm benchmark
```

Select a specific fixture:

```sh
DOCUFLOW_FIXTURE=benchmark-fixtures/docuflow-02000-pages.pdf pnpm benchmark
```

### Latest Chromium benchmark results

Five ten-second runs were completed for each fixture. The table reports the median of those five runs.

| Fixture     | rAF callbacks/s | Frame interval P95 | First page paint | PDF.js render P95 | Canvas memory |
| ----------- | --------------: | -----------------: | ---------------: | ----------------: | ------------: |
| 1,000 pages |           84.05 |            26.1 ms |         318.8 ms |           25.5 ms |       18.1 MB |
| 2,000 pages |           84.14 |            26.1 ms |         322.7 ms |           25.5 ms |       18.1 MB |
| 5,000 pages |           85.02 |            26.1 ms |         336.2 ms |           19.9 ms |       22.7 MB |

All 15 runs completed with zero long tasks and zero active or queued renders at the final measurement.

### Cross-browser baseline

The cross-browser suite uses the same device scale factor (DPR 1) for Chromium, Firefox and WebKit. The recorded baseline is:

| Browser  | rAF callbacks/s | Frame interval P95 | First page paint | Canvas memory | PDF.js render P95 |
| -------- | --------------: | -----------------: | ---------------: | ------------: | ----------------: |
| Chromium |           74.82 |            25.8 ms |           345 ms |       36.3 MB |           28.8 ms |
| Firefox  |          119.73 |            9.04 ms |           352 ms |       31.7 MB |           32.0 ms |
| WebKit   |           59.81 |            26.0 ms |           202 ms |       36.3 MB |           32.0 ms |

Run the complete browser suite with:

```sh
pnpm test:e2e
```

### Large-document stress tests

In addition to generated benchmark fixtures, DocuFlow has been opened with large externally generated PDFs:

| PDF size |  Pages | Result                                                             |
| -------- | -----: | ------------------------------------------------------------------ |
| 500 MB   | 10,000 | All 10,000 pages displayed and navigable                           |
| 1.05 GB  | 20,000 | All 20,000 pages displayed and navigable using segmented scrolling |

The 1.05 GB test exercises the logical scrollbar and page navigation across multiple physical scroll windows. The viewer was navigated through the document in both directions.

### Lifecycle and resource tests

The Playwright suite also covers document replacement, rapid scroll cancellation, password-protected PDFs, rendering correctness, accessibility, and memory stability.

Recorded stress-test results:

- Six replacement cycles with 160-page documents: peak canvas memory 18.1 MB and four peak rendered pages.
- 23 rapid bidirectional scroll jumps: eight rendered pages/canvases, zero active renders and zero queued renders.
- Cross-browser E2E coverage across Chromium, Firefox and WebKit.

## Keyboard shortcuts

| Key                   | Action                      |
| --------------------- | --------------------------- |
| `Esc`                 | Close the current document  |
| `N`                   | Next page                   |
| `P`                   | Previous page               |
| `G`                   | Focus the page-number field |
| `PageDown` / `PageUp` | Scroll by page              |
| `Home` / `End`        | First / last page           |

Shortcuts do not intercept typing in form controls or active text selection.

## Development

Requires Node.js 26 and pnpm 12.

```sh
pnpm install
pnpm dev
```

## Checks

```sh
pnpm check
pnpm test:e2e
pnpm build
```
