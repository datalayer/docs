/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The open document, in the main slot: the package's `Editor`, started from
 * the document's editor state, saving every change back through the store
 * (to the backend when the plugin was given one), a moment after typing stops.
 *
 * The editor is loaded on first use: importing the plugin does not pull the
 * whole editor — Lexical, the Jupyter stack, Excalidraw — into a host that
 * never opens a document.
 *
 * @module plugin/DocsView
 */

import type { JSX } from 'react';
import { Suspense, lazy, useMemo, useRef } from 'react';
import { defineExtension, type AnyLexicalExtensionArgument } from 'lexical';
import { Spinner, Text } from '@primer/react';
import { Box } from '@datalayer/primer-addons';
import { LexicalProvider } from '../context/LexicalContext';
import {
  docId,
  replaceDoc,
  useDocsState,
  useOpenDoc,
  type DocContent,
} from './store';

const Editor = lazy(() => import('../editor/Editor'));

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

export const DocsView = (): JSX.Element | null => {
  const open = useOpenDoc();
  const { browserKernel } = useDocsState();
  const id = open ? docId(open) : undefined;
  const revision = open?.revision ?? 0;
  // The state the editor starts from is read once per document: a save
  // rewrites the catalog's copy, and the editor must not be rebuilt for it.
  // Replaced by a command (an agent's), the document is read again: an editor
  // still on the old state would save it over the change.
  const initial = useRef<{ key?: string; state?: string }>({});
  const key = id ? `${id}@${revision}` : undefined;
  if (open && initial.current.key !== key) {
    initial.current = { key, state: JSON.stringify(open.content) };
  }
  const extensions = useMemo<AnyLexicalExtensionArgument[]>(
    () =>
      id
        ? [
            createSaveExtension(content => {
              void replaceDoc(id, { content }, { revision }).catch(error =>
                console.error(`[docs] ${id} was not saved`, error),
              );
            }),
          ]
        : [],
    [id, revision],
  );
  if (!open || !id) {
    return null;
  }
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        // The page spans the viewport, less the title, the toolbar and the
        // shell around it, and a margin at the bottom.
        '& .editor-scroller': { minHeight: 'calc(100dvh - 260px)' },
      }}
    >
      <Text as="h2" sx={{ fontSize: 3, fontWeight: 'bold', m: 0 }}>
        {open.title}
      </Text>
      {/* The editor's own skeleton waits inside it, for a collaborative room. */}
      {/* The editor reports itself to the Lexical context (useLexical). */}
      <LexicalProvider key={key}>
        <Suspense fallback={<Spinner size="medium" />}>
          <Editor
            id={id}
            initialEditorState={initial.current.state}
            extensions={extensions}
            lite={browserKernel}
          />
        </Suspense>
      </LexicalProvider>
    </Box>
  );
};

export default DocsView;
