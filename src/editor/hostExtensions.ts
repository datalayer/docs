/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What a host adds to the editor to hold a document: Lexical extensions that
 * hand every change out (debounced), make the editor read-only, and track
 * its latest state and the block last selected. The docs view of the Reactor
 * plugin and the embeddable `DocEditor` are both built on them.
 *
 * @module editor/hostExtensions
 */

import {
  $getNearestNodeFromDOMNode,
  $getRoot,
  $getSelection,
  $isNodeSelection,
  $isRangeSelection,
  $isRootNode,
  $parseSerializedNode,
  CLICK_COMMAND,
  COMMAND_PRIORITY_LOW,
  defineExtension,
  type EditorState,
  type LexicalEditor,
  type LexicalNode,
  type SerializedLexicalNode,
} from 'lexical';
import { mergeRegister } from '@lexical/utils';
import type { DocContent } from '../plugin/store';

/** How long typing must pause before a change is saved. */
export const SAVE_DELAY_MS = 800;

/**
 * An extension that hands every content change to `save`, debounced. A
 * selection move is not a change: only updates with dirty nodes count.
 */
export const createSaveExtension = (
  save: (content: DocContent) => void,
  delay = SAVE_DELAY_MS,
) =>
  defineExtension({
    name: '@datalayer/docs/plugin/Save',
    register: editor => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const unregister = editor.registerUpdateListener(
        ({ editorState, dirtyElements, dirtyLeaves }) => {
          if (dirtyElements.size === 0 && dirtyLeaves.size === 0) {
            return;
          }
          clearTimeout(timer);
          timer = setTimeout(
            () => save(editorState.toJSON() as unknown as DocContent),
            delay,
          );
        },
      );
      return () => {
        clearTimeout(timer);
        unregister();
      };
    },
  });

/** An extension that makes the editor read-only: what an example opens in. */
export const ReadOnlyExtension = defineExtension({
  name: '@datalayer/docs/plugin/ReadOnly',
  editable: false,
});

/** The top-level block a node sits in, by its place under the root. */
const $topLevelIndex = (start: LexicalNode | null): number | undefined => {
  let node = start;
  if (!node || $isRootNode(node)) {
    return undefined;
  }
  let parent = node.getParent();
  while (parent && !$isRootNode(parent)) {
    node = parent;
    parent = node.getParent();
  }
  return parent ? node.getIndexWithinParent() : undefined;
};

/**
 * What the open editor holds now, for the header: its latest state (ahead of
 * the catalog while a save waits) and the top-level block last selected or
 * clicked — a click counts on a read-only example, where there is no caret.
 */
export const createDocTracker = () => {
  let latest: EditorState | undefined;
  let block: number | undefined;
  let held: LexicalEditor | undefined;
  const extension = defineExtension({
    name: '@datalayer/docs/plugin/Tracker',
    register: editor => {
      held = editor;
      return mergeRegister(
        () => {
          if (held === editor) {
            held = undefined;
          }
        },
        editor.registerUpdateListener(({ editorState }) => {
          latest = editorState;
          const at = editorState.read(() => {
            const selection = $getSelection();
            if ($isRangeSelection(selection)) {
              return $topLevelIndex(selection.anchor.getNode());
            }
            if ($isNodeSelection(selection)) {
              return $topLevelIndex(selection.getNodes()[0] ?? null);
            }
            return undefined;
          });
          if (at !== undefined) {
            block = at;
          }
        }),
        editor.registerCommand(
          CLICK_COMMAND,
          event => {
            const target = event.target;
            if (target instanceof Node) {
              const at = $topLevelIndex($getNearestNodeFromDOMNode(target));
              if (at !== undefined) {
                block = at;
              }
            }
            return false;
          },
          COMMAND_PRIORITY_LOW,
        ),
      );
    },
  });
  return {
    extension,
    content: (): DocContent | undefined =>
      latest?.toJSON() as unknown as DocContent | undefined,
    block: (): number | undefined => block,
    /**
     * Replace what the editor holds with `content`, as one edit of its own:
     * a room it is bound to hears it as it hears somebody typing. Refused,
     * with a sentence, while the editor is not drawn (a room that has not
     * sent its document yet), when it takes no input (view only), and for a
     * block it does not know: nothing is changed then.
     */
    replace: (content: DocContent): void => {
      const editor = held;
      if (!editor || !editor.getRootElement()) {
        throw new Error(
          'The document is not on screen yet: it is replaced once its editor shows it.',
        );
      }
      if (!editor.isEditable()) {
        throw new Error('The document is open to view only: it is not replaced.');
      }
      const children = Array.isArray(content.root.children)
        ? (content.root.children as SerializedLexicalNode[])
        : [];
      let failure: unknown;
      editor.update(
        () => {
          try {
            // Every block is made before the document is emptied: a block
            // the editor does not know leaves the document as it was.
            const nodes = children.map($parseSerializedNode);
            const root = $getRoot();
            root.clear();
            root.append(...nodes);
          } catch (error) {
            failure = error;
          }
        },
        { discrete: true },
      );
      if (failure) {
        throw failure instanceof Error ? failure : new Error(String(failure));
      }
    },
  };
};
