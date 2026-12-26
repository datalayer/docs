/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Keep a block's own events from the editor around it.
 *
 * A block that edits in place — a spreadsheet's grid, a deck's panels —
 * handles its keys, pointer, clipboard and typing itself; the editor would
 * otherwise move its caret, delete the block or take the text typed into
 * the block. The editor listens on its root, which the block sits in, and
 * React — the block's own handlers — further up still, so stopping the
 * events on the way up would silence the block too. They are marked
 * instead: Lexical's root listeners pass over an event marked handled, and
 * React still gets it.
 *
 * Only events whose target is inside the element are marked: the listeners
 * are on the element, so the editor's own keys (a menu open over the
 * document, the caret in a paragraph) are never touched.
 *
 * @module components/useKeptEvents
 */

import { useEffect, useRef } from 'react';
import { stopLexicalPropagation } from 'lexical';

/** The events a block that edits in place keeps from the editor. */
export const KEPT_EVENTS = [
  'keydown',
  'pointerdown',
  'click',
  'beforeinput',
  'input',
  'compositionstart',
  'compositionend',
  'copy',
  'cut',
  'paste',
  'drop',
  'dragstart',
  'dragover',
  'dragend',
] as const;

/**
 * A ref for the block's element: the `events` that happen inside it are
 * kept from the editor, the ones `keep` says yes to (all, when absent).
 */
export function useKeptEvents<T extends HTMLElement = HTMLDivElement>(
  events: readonly string[] = KEPT_EVENTS,
  keep?: (event: Event) => boolean,
) {
  const element = useRef<T | null>(null);
  const keepRef = useRef(keep);
  useEffect(() => {
    keepRef.current = keep;
  }, [keep]);
  useEffect(() => {
    const target = element.current;
    if (!target) {
      return;
    }
    const mark = (event: Event) => {
      if (keepRef.current && !keepRef.current(event)) {
        return;
      }
      stopLexicalPropagation(event);
    };
    for (const type of events) {
      target.addEventListener(type, mark);
    }
    return () => {
      for (const type of events) {
        target.removeEventListener(type, mark);
      }
    };
  }, [events]);
  return element;
}
