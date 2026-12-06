/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import * as Reactor from '@datalayer/reactor';
import { setReactorSharedModules } from '@datalayer/reactor';
import * as ReactorReact from '@datalayer/reactor/react';
import { ScrollbarStyles, ThemedProvider, useThemeStore } from '@datalayer/primer-addons';
import '../../style/index.css';
import App from './App';

/**
 * What an extension installed beside the server may borrow from this shell:
 * publishing our React keeps a module fetched at runtime from bringing a
 * second one whose hooks throw.
 */
setReactorSharedModules({
  react: React,
  '@datalayer/reactor': Reactor,
  '@datalayer/reactor/react': ReactorReact,
});

/**
 * The Docs shell opens in the metal theme, dark, until the reader picks
 * another in it: applied once, then the stored choice is theirs (as Decks).
 */
const DEFAULT_THEME_APPLIED = 'datalayer-docs-default-theme';

function applyDefaultTheme() {
  if (window.localStorage.getItem(DEFAULT_THEME_APPLIED) === 'metal-dark') {
    return;
  }
  const store = useThemeStore.getState();
  store.setTheme('metal', false);
  store.setColorMode('dark');
  window.localStorage.setItem(DEFAULT_THEME_APPLIED, 'metal-dark');
}

applyDefaultTheme();

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemedProvider useStore={useThemeStore}>
      {/* primer-addons' discreet scrollbar, for every element of the page. */}
      <ScrollbarStyles global />
      <App />
    </ThemedProvider>
  </React.StrictMode>,
);
