# DocuFlow

A high-performance PDF viewer built for large documents.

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

## GitHub Pages

The `main` branch is built and deployed to GitHub Pages by `.github/workflows/deploy.yml`.

In **Settings → Pages**, set the publishing source to **GitHub Actions**. The Vite build is configured for the project URL `/docuflow/`.
