/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * No plugins here: rsbuild would apply them to every stylesheet. The PostCSS
 * plugins are chosen per file in `app/bundling.ts` (Tailwind for this
 * package's styles, not a dependency's). This file stops rsbuild's search
 * before the package's own postcss.config.js.
 */
module.exports = { plugins: {} };
