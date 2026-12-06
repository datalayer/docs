/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import { useEffect } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';

/** How long after the editor mounts the late scrolls are still undone. */
const SETTLE_MS = 1500;

/**
 * Opens a document at its top. Loading it can leave the page scrolled
 * anywhere: the previous page's position, a selection restored at the end,
 * a cell or an embed that scrolls itself into view while it renders. This
 * puts the window and the editor's scroller back at the top once the editor
 * is there, and again on each update while the document settles.
 */
export function ScrollToTopPlugin(): null {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    const toTop = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      const root = editor.getRootElement();
      const scroller = root?.closest('.editor-scroller');
      if (scroller) {
        scroller.scrollTop = 0;
      }
    };
    toTop();
    const frame = requestAnimationFrame(toTop);
    const until = Date.now() + SETTLE_MS;
    const unregister = editor.registerUpdateListener(() => {
      if (Date.now() < until) {
        requestAnimationFrame(toTop);
      }
    });
    const stop = setTimeout(unregister, SETTLE_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(stop);
      unregister();
    };
  }, [editor]);
  return null;
}

export default ScrollToTopPlugin;
