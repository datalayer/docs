/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The SVGs of the Datalayer design library, as the decks offer them.
 *
 * The list is the decks' design-svg plugin's: one component per SVG of
 * `@datalayer/design`, each in a box of its own that fills the place it is
 * given and recolours through `colors`. Read from the plugin's eager entry,
 * fetched the first time a design SVG block or its picker is drawn, so an
 * editor that never shows one never downloads the illustrations.
 *
 * @module components/designSvgs
 */

import { useEffect, useState } from 'react';
import type { DeckComponentDefinition } from '@datalayer/decks';
import { getColorPalette, type ColorPalette } from '@datalayer/primer-addons';
import { useDocThemeStore } from '../context/DocThemeStoreContext';

/** One design SVG: its name (`SvgDeckArtifact`), what it draws, and the component that draws it. */
export type DesignSvg = DeckComponentDefinition;

let loading: Promise<readonly DesignSvg[]> | null = null;

/** Every design SVG, by name, fetched once. */
export function loadDesignSvgs(): Promise<readonly DesignSvg[]> {
  if (!loading) {
    loading = import('@datalayer/decks/plugin/design-svg/eager').then(
      ({ DecksDesignSvgEagerPlugin }) =>
        (DecksDesignSvgEagerPlugin.contributes ?? []).map(
          record => record.value as DesignSvg,
        ),
    );
    // A failed fetch is tried again by the next block.
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

/** The design SVGs, once fetched; the error that stopped them, or `null` while they come. */
export function useDesignSvgs(): readonly DesignSvg[] | Error | null {
  const [svgs, setSvgs] = useState<readonly DesignSvg[] | Error | null>(null);
  useEffect(() => {
    let live = true;
    loadDesignSvgs().then(
      found => live && setSvgs(found),
      error =>
        live &&
        setSvgs(error instanceof Error ? error : new Error(String(error))),
    );
    return () => {
      live = false;
    };
  }, []);
  return svgs;
}

const noStore = (): null => null;

/**
 * The document's palette, for a design SVG's `colors`: the SVG is then drawn
 * in the document's theme and mode rather than the page's. Nothing when the
 * host gave the document no theme store of its own.
 */
export function useDocumentPalette(): ColorPalette | undefined {
  const store = useDocThemeStore();
  // The store is the document's for as long as the block is drawn.
  const theme = (store ?? noStore)();
  if (!theme) {
    return undefined;
  }
  return getColorPalette(
    theme.theme as Parameters<typeof getColorPalette>[0],
    theme.colorMode as Parameters<typeof getColorPalette>[1],
  );
}
