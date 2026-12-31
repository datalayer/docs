/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The editor of the open document, as the commands see it: its latest state
 * (ahead of the catalog while a save waits) and the top-level block last
 * selected or clicked. The docs view says which editor is on screen; a
 * command that exports reads it, and falls back on the catalog's copy when
 * no editor is mounted.
 *
 * @module plugin/openEditor
 */

import type { DocContent } from './store';

export type OpenDocEditor = {
  /** The document it shows. */
  id: string;
  /** Its latest state; none before its first update. */
  content: () => DocContent | undefined;
  /** The top-level block last selected or clicked; none yet. */
  block: () => number | undefined;
  /**
   * Replace what it holds, as one edit of its own: given for a document
   * kept by a room that takes no whole file (a document of a space), which
   * hears the edit as it hears somebody typing. Throws, with a sentence,
   * when the editor cannot take it (not drawn yet, view only, a block it
   * does not know).
   */
  replace?: (content: DocContent) => void;
};

let current: OpenDocEditor | undefined;

/** Say which editor is on screen; the returned function says it left. */
export const setOpenDocEditor = (editor: OpenDocEditor): (() => void) => {
  current = editor;
  return () => {
    if (current === editor) {
      current = undefined;
    }
  };
};

/** The editor on screen, when it shows this document. */
export const getOpenDocEditor = (id: string): OpenDocEditor | undefined =>
  current?.id === id ? current : undefined;
