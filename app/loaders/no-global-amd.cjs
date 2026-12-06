/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A UMD module's AMD branch, switched off: it takes its CommonJS branch.
 *
 * The browser kernel's loader puts a global AMD `define` on the page, and a
 * UMD module loaded after it (Excalidraw's es6-promise-pool) registered
 * itself there instead of exporting, leaving its importer with nothing
 * ("is not a constructor"). Rspack's own AMD support, the other way out,
 * breaks other modules when on for the whole bundle.
 */
module.exports = function noGlobalAmd(source) {
  return source.replace(/typeof define === 'function' && define\.amd/g, 'false');
};
