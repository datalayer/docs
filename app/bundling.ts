/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What the Jupyter stack needs from rsbuild, shared by the interface
 * (`app/rsbuild.config.ts`) and the container (`extension/rsbuild.config.ts`):
 * the same answers the decks interface gives (see its `app/rsbuild.config.ts`).
 *
 * - `process` in the browser: Lezer reads `process.env.LOG`.
 * - `*.raw.css` as text: `@jupyterlab/apputils-extension` injects it itself.
 * - `.whl` as an asset: piplite's wheels for the Pyodide kernel.
 * - `stream` and `assert` for plotly's image probe; `next/*` never.
 */

import { rspack, type RsbuildConfig } from '@rsbuild/core';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export const jupyterBundling: Pick<RsbuildConfig, 'tools' | 'resolve'> = {
  tools: {
    rspack: {
      plugins: [
        new rspack.ProvidePlugin({
          process: require.resolve('process/browser.js'),
        }),
      ],
    },
    bundlerChain(chain, { CHAIN_ID }) {
      chain.module.rule(CHAIN_ID.RULE.CSS).exclude.add(/\.raw\.css$/);
      chain.module
        .rule('raw-css')
        .test(/\.raw\.css$/)
        .type('asset/source');
      chain.module
        .rule('wheel')
        .test(/\.whl$/)
        .type('asset/resource');
    },
  },
  resolve: {
    dedupe: ['react', 'react-dom', 'styled-components', '@primer/react'],
    alias: {
      stream$: require.resolve('stream-browserify'),
      assert$: require.resolve('assert'),
      'next/navigation': false,
      'next/router': false,
    },
  },
};
