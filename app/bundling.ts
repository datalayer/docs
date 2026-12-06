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
 * - Tailwind for this package's styles only: a dependency's stylesheet gets
 *   autoprefixer alone (Tailwind's import resolver does not know the `~package`
 *   prefix `@jupyterlab/apputils-extension` uses), decided per file.
 * - a UMD module's AMD branch off (`loaders/no-global-amd.cjs`): the browser
 *   kernel's loader puts a global `define` on the page.
 * - one Primer: `@primer/react` and its `experimental` subpath named exactly
 *   (as decks does), since `dedupe`, a prefix alias underneath, bypasses
 *   Primer's `exports` map and cannot find `experimental` as a path.
 */

import { rspack, type RsbuildConfig } from '@rsbuild/core';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const tailwind = require('@tailwindcss/postcss');
const autoprefixer = require('autoprefixer');

export const jupyterBundling: Pick<RsbuildConfig, 'tools' | 'resolve'> = {
  tools: {
    postcss(options) {
      options.postcssOptions = (loaderContext: { resourcePath: string }) => ({
        config: false,
        plugins: /[\\/]node_modules[\\/]/.test(loaderContext.resourcePath)
          ? [autoprefixer()]
          : [tailwind(), autoprefixer()],
      });
    },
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
        .rule('no-global-amd')
        .test(/[\\/]es6-promise-pool[\\/]/)
        .use('no-global-amd')
        .loader(require.resolve('./loaders/no-global-amd.cjs'));
      chain.module
        .rule('wheel')
        .test(/\.whl$/)
        .type('asset/resource');
    },
  },
  resolve: {
    dedupe: ['react', 'react-dom', 'styled-components'],
    alias: {
      '@primer/react$': require.resolve('@primer/react'),
      '@primer/react/experimental$': require.resolve('@primer/react/experimental'),
      stream$: require.resolve('stream-browserify'),
      assert$: require.resolve('assert'),
      'next/navigation': false,
      'next/router': false,
    },
  },
};
