# DocuFlow

A high-performance PDF viewer built for large documents. DocuFlow uses PDF.js for PDF interpretation, canvas rendering for page rasterization, a selectable PDF.js text layer, and windowed virtualization to keep the browser's physical scroll range bounded while navigating very large documents.

## Features

- Virtualized continuous-page rendering with a bounded render scheduler.
- Segmented logical scrolling for documents beyond browser scroll-height limits.
- Canvas rendering with selectable, copyable PDF text.
- Direct page navigation, previous/next controls, logical scrollbar and keyboard shortcuts.
- Render cancellation, document replacement, password-protected PDFs and resource cleanup.
- Compact live performance HUD with detailed metrics in its diagnostics popover.

## Engineering Decisions

DocuFlow is built around a small set of deliberate performance and architecture choices:

- **Priority-based Render Scheduler**  
  Pages are rendered through a bounded, cancellable scheduler that prioritizes visible content and the direction of travel. At most three render tasks execute at once. Queued work is reprioritized as the reader moves, and work that is no longer needed can be cancelled before or during execution. This keeps rendering work predictable and prevents a backlog from building up during fast scrolling.

- **Segmented Virtualization**  
  Instead of giving the browser a scroll range for the entire document, DocuFlow maintains a moving window of pages. The physical window is capped at 800 pages and shifts in segments of up to 400 pages as the reader approaches its boundaries. The logical document remains navigable independently of that window, removing browser scroll-height limits and allowing navigation through documents with tens of thousands of pages.

- **Stable Window Rebasing**  
  When the virtual window shifts, DocuFlow updates its logical scroll offset and adjusts the physical scroll position so the visible content stays in place. Page-height estimates provide positions for pages that have not yet been measured; virtualizer measurements refine those positions as pages are rendered. The logical scrollbar is calculated from document height and pixel offset rather than page number, so it continues to represent progress through documents with different page dimensions. This provides continuous navigation without visible jumps, including on documents larger than 1GB.

- **Strict Render Cancellation & Generation Tracking**  
  Every page render has an identifiable task and can be cancelled. Cancellation reaches both PDF.js canvas rendering and the independently rendered text layer. Obsolete work is prevented from becoming the current page output, and canvas backing stores are released when rendering is cancelled or cleaned up. A replacement render for the same page does not start while its previous active task is still settling. This prevents stale work from interfering with newer navigation and keeps rapid scrolling and document replacement responsive.

- **Bounded Memory Footprint**  
  Only the pages needed by the virtualized window are kept rendered, and render concurrency is bounded. DocuFlow tracks each page's canvas allocation using its backing-store dimensions (`width × height × 4`), along with rendered-page, active-render and queued-render counts. When a page is released, its canvas allocation is removed and its backing store is cleared. This keeps canvas memory controlled even when viewing extremely large files.

- **First-class Performance Instrumentation**  
  The viewer measures page acquisition, render setup, PDF.js render time, scheduler wait, render execution, total render-request time, canvas memory and active/queued work. P95 values are calculated from a rolling window of up to 200 samples. Document-open, document-ready and first-page-painted marks are recorded, while the live performance HUD exposes the current metrics and detailed diagnostics. The benchmark suite also records rAF callback cadence, frame-interval P50/P95 and long tasks. These measurements were used to guide and evaluate the viewer's performance work.

### Rendering and document lifecycle

Canvas rendering and the selectable PDF.js text layer are separate parts of the page-rendering pipeline. Both use the page viewport, and the text layer's `--total-scale-factor` is synchronized with the viewport scale so selectable text remains aligned with the rendered page. The canvas stays hidden until rendering succeeds, and the first-page-painted mark is recorded after both canvas and text-layer rendering have completed.

Document loading is coordinated with sequence identifiers. Starting a newer load invalidates older asynchronous work; the previous PDF.js loading task is destroyed and its pending destruction is awaited before the replacement load proceeds. Password callbacks are scoped to the active load, and closing or unmounting the viewer invalidates outstanding work and releases the loading task. This keeps document replacement from allowing an older load to take ownership of the viewer state.

### Navigation

Next/previous controls, direct page entry, keyboard navigation and the logical scrollbar use the same page-navigation path. Navigation is based on virtualizer offsets and the logical document position, including the 16-pixel spacing around the page list. Current-page tracking uses the measured page ranges and logical reading offset, accounting for page boundaries and gaps rather than relying only on the nearest page index.

### Repeatable performance testing

The fixture generator creates deterministic text-heavy, vector-heavy, table, image and mixed-content PDFs using a fixed seed. Each fixture includes a manifest with its byte size, SHA-256 digest, page count and content composition. The Playwright benchmark runs a ten-second forward-and-back scrolling workload and records frame intervals, long tasks, document-ready and first-page-paint times, render-stage P95 values, canvas memory and scheduler state.

The browser suite also exercises rapid bidirectional scrolling, render cancellation, repeated document replacement, memory stability, password-protected PDFs, rendering correctness and accessibility across Chromium, Firefox and WebKit. The measured results and large-document stress tests are recorded in the [Performance testing](#performance-testing) section below.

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
| `C`                   | Close the current document  |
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
