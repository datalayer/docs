/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The docs plugin as a Module Federation container, built straight into the
 * wheel's `share/`.
 *
 * `datalayer_docs/extension.py` publishes this as the frontend half of the
 * extension: a Reactor host that bootstraps its installed extensions loads
 * `remoteEntry.js`, asks the container for `./plugin`, and gets `DocsPlugin`.
 * React, the reactor and Primer are `shared` singletons, so the plugin runs
 * on the host's copies rather than bringing a second React along.
 *
 * `npm run extension:dev` serves the same container on :5193 with hot
 * updates; a running host swaps it in with
 * `updateFederatedRemote('datalayer_docs', 'http://localhost:5193/remoteEntry.js')`.
 */

import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { pluginModuleFederation } from '@module-federation/rsbuild-plugin';
import { jupyterBundling } from '../app/bundling';

const singleton = { singleton: true } as const;

export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    pluginReact(),
    pluginModuleFederation({
      name: 'datalayer_docs',
      // Named, because `datalayer_docs/extension.py` publishes exactly this file.
      filename: 'remoteEntry.js',
      exposes: { './plugin': './src/plugin.ts' },
      shared: {
        react: { singleton: true, requiredVersion: '^19.0.0' },
        'react-dom': { singleton: true, requiredVersion: '^19.0.0' },
        '@datalayer/reactor': singleton,
        '@datalayer/reactor/react': singleton,
        '@primer/react': singleton,
        '@primer/octicons-react': singleton,
        '@datalayer/primer-addons': singleton,
        'styled-components': singleton,
      },
      dts: false,
    }),
  ],
  source: { entry: { index: './src/plugin.ts' } },
  ...jupyterBundling,
  server: { port: 5193 },
  output: {
    assetPrefix: 'auto',
    cleanDistPath: true,
    distPath: { root: '../share/datalayer/reactor/extensions/docs' },
  },
});
