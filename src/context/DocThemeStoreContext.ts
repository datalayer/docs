/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The theme store the document is drawn with, for a block that themes a
 * surface of its own.
 *
 * `LexicalPrimerThemeProvider` draws the editor from the store its host
 * hands it, which need not be primer-addons' page-wide one. A block that
 * draws through a package with its own idea of the theme — a deck's
 * controls (`DeckView`) read primer-addons' store unless told otherwise —
 * reads the document's store here, so the deck looks the same with its
 * controls shown as without. `null` outside the provider: the block keeps
 * the package's default.
 *
 * @module context/DocThemeStoreContext
 */

import { createContext, useContext } from 'react';

/** What a primer-addons theme store hook gives: the variant and the mode. */
export type DocThemeStore = () => {
  theme: string;
  colorMode: string;
};

export const DocThemeStoreContext = createContext<DocThemeStore | null>(null);

/** The document's theme store, or `null` when the host gave none. */
export const useDocThemeStore = (): DocThemeStore | null =>
  useContext(DocThemeStoreContext);
