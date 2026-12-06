/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Tailwind for this package's own styles only. A dependency's stylesheet
 * (JupyterLab's, under node_modules) is left to autoprefixer: Tailwind's
 * import resolver does not know webpack's `~package` prefix, and
 * `@jupyterlab/apputils-extension` imports `~react-toastify/...`.
 */
module.exports = api => {
  const file = (api && (api.file || api.resourcePath)) || '';
  const dependency = /[\\/]node_modules[\\/]/.test(file);
  return {
    plugins: dependency
      ? { autoprefixer: {} }
      : { '@tailwindcss/postcss': {}, autoprefixer: {} },
  };
};
