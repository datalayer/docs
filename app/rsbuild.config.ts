/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The Docs interface, built into the wheel.
 *
 * The output lands under `share/datalayer/reactor/apps/docs`, which is what
 * `docs server` serves and what `hatch` packages.
 *
 * `__DOCS_BACKEND_URL__` is empty in a production build — the Python host
 * serves this bundle from the same origin as the API — and points at the
 * default port in development, where Rsbuild is here and uvicorn is there.
 */

import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { pluginStyledComponents } from '@rsbuild/plugin-styled-components';
import { jupyterBundling } from './bundling';

export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    pluginReact(),
    pluginStyledComponents({ displayName: true, fileName: false }),
  ],
  source: {
    entry: { index: './src/main.tsx' },
    define: {
      __DOCS_BACKEND_URL__: JSON.stringify(
        process.env.DOCS_BACKEND_URL ??
          (process.env.NODE_ENV === 'production'
            ? ''
            : 'http://localhost:8798'),
      ),
    },
  },
  html: { title: 'Datalayer Docs' },
  ...jupyterBundling,
  server: { port: 5192 },
  output: {
    distPath: { root: '../share/datalayer/reactor/apps/docs' },
    cleanDistPath: true,
    // Absolute, so a route like /documents/notes/hello still finds the bundle.
    assetPrefix: '/',
  },
});
