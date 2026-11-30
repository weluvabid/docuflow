import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

const INLINE_CSS_MAX_BYTES = 24 * 1024;

function inlineSmallCss(): Plugin {
  return {
    name: 'docuflow-inline-small-css',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const cssAssets = Object.values(bundle).filter(
        (asset) => asset.type === 'asset' && asset.fileName.endsWith('.css'),
      );

      // Keep CSS independently cacheable when the combined application and
      // PDF.js styles exceed the small-document threshold.
      if (cssAssets.length !== 1) {
        return;
      }

      const cssAsset = cssAssets[0];

      if (!cssAsset || cssAsset.type !== 'asset') {
        return;
      }

      const css =
        typeof cssAsset.source === 'string'
          ? cssAsset.source
          : new TextDecoder().decode(cssAsset.source);

      if (new TextEncoder().encode(css).byteLength > INLINE_CSS_MAX_BYTES) {
        return;
      }

      let inlined = false;

      for (const asset of Object.values(bundle)) {
        if (asset.type !== 'asset' || !asset.fileName.endsWith('.html')) {
          continue;
        }

        const html =
          typeof asset.source === 'string' ? asset.source : new TextDecoder().decode(asset.source);

        const nextHtml = html.replace(/<link\b[^>]*>/gi, (tag) => {
          if (!tag.includes(cssAsset.fileName) || !/\brel=["']stylesheet["']/i.test(tag)) {
            return tag;
          }

          inlined = true;
          const safeCss = css.replace(/<\/style/gi, '<\\/style');

          return `<style>\n${safeCss}\n</style>`;
        });

        if (nextHtml !== html) {
          asset.source = nextHtml;
        }
      }

      if (inlined) {
        delete bundle[cssAsset.fileName];
      }
    },
  };
}

export default defineConfig({
  base: '/docuflow/',
  plugins: [react(), tailwindcss(), inlineSmallCss()],
});
