/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What the container exposes as `./plugin`: the docs plugin, default export,
 * which is what a host's remote loader reads.
 */

export {
  DocsPlugin,
  DOCS_COMMANDS,
  DOCS_DATA_COMMANDS,
  DOCS_PLUGIN_NAME,
} from '../../src/plugin';
export { default } from '../../src/plugin';
