/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The document editor as one component, for a host that holds the document
 * itself: an IDE's webview, a desktop app, another product's page. A
 * document in (`content`, a Lexical editor state), every change out
 * (`onChange`, a moment after typing stops), and nothing assumed of the
 * host: no router, no sign-in, no server, no Reactor platform.
 *
 * The editor is loaded on first use, so importing this module does not pull
 * Lexical, the Jupyter stack and Excalidraw until one is shown. Code cells
 * run only when the host says on what (`runtimeEnabled`, with `lite` for a
 * kernel in the browser or the host's Jupyter context around it).
 *
 * @module embed/DocEditor
 */

import type { JSX, ReactNode } from 'react';
import { Suspense, lazy, useMemo, useRef } from 'react';
import type { AnyLexicalExtensionArgument } from 'lexical';
import type { Lite } from '@datalayer/jupyter-react';
import { Box } from '@datalayer/primer-addons';
import { LexicalProvider } from '../context/LexicalContext';
import type { DocBlock } from '../context/DocBlocksContext';
import {
  ReadOnlyExtension,
  SAVE_DELAY_MS,
  createSaveExtension,
} from '../editor/hostExtensions';
import type { DocContent } from '../plugin/store';
import type { DocCollaboration } from '../collaboration/room';
import { parseDocsFile } from './docsFile';

const Editor = lazy(() => import('../editor/Editor'));

export type DocEditorProps = {
  /**
   * The document: a Lexical editor state as an object, or the text of a
   * `.docs` file (a stored document, or an editor state alone).
   * Read when the editor is built: at mount, and again when `documentKey`
   * changes. Absent, the editor starts on an empty paragraph.
   */
  content?: DocContent | string;
  /**
   * Which document this is. Change it to show another one, or the same one
   * read again (the file changed under the editor): the editor is rebuilt
   * from `content`.
   */
  documentKey?: string;
  /**
   * The document as a room, edited with others: a `document` room of
   * `@datalayer/loro-sync` the host joined, or the options of one to join
   * (`{url, id, token, user}`). The room says what the editor holds:
   * `content` is not read. `onChange` still tells every change, the
   * others' included.
   */
  collaboration?: DocCollaboration;
  /** Every change of the content, a moment after typing stops; never for a selection move. */
  onChange?: (content: DocContent) => void;
  /** How long typing must pause before `onChange`, in ms. */
  changeDelay?: number;
  /** Show the document and let nobody change it: `onChange` is never called. */
  readOnly?: boolean;
  /** Blocks added to the insert menus, after the editor's own. Keep the array stable. */
  blocks?: readonly DocBlock[];
  /** More Lexical extensions, or the bundled ones configured. Keep the array stable. */
  extensions?: AnyLexicalExtensionArgument[];
  /** The document's id for the agent's block tools; without it they do not reach this editor. */
  id?: string;
  /** Run the code cells; off by default: a host says what they run on. */
  runtimeEnabled?: boolean;
  /** A kernel in the browser for the cells: `true` for Pyodide, or a JupyterLite kernel package. */
  lite?: Lite;
  /** The Jupyter service manager for the cells and the block tools, when the host has one. */
  serviceManager?: unknown;
  /** How tall the editor's scrolling area is, in CSS; as tall as its content when absent. */
  height?: string;
  /** What is shown while the editor loads. */
  fallback?: ReactNode;
};

/** The document editor: a Lexical editor state in, its changes out. */
export const DocEditor = ({
  content,
  documentKey,
  collaboration,
  onChange,
  changeDelay = SAVE_DELAY_MS,
  readOnly = false,
  blocks,
  extensions,
  id,
  runtimeEnabled = false,
  lite,
  serviceManager,
  height,
  fallback = null,
}: DocEditorProps): JSX.Element => {
  // Read once per document: the editor holds the content from then on, and a
  // host echoing `onChange` back into `content` must not rebuild it.
  const state = useMemo(
    () => {
      if (content === undefined) {
        return undefined;
      }
      return typeof content === 'string'
        ? JSON.stringify(parseDocsFile(content).content)
        : JSON.stringify(content);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [documentKey],
  );
  // The latest `onChange` is the one called: the editor is not rebuilt for a new function.
  const changed = useRef(onChange);
  changed.current = onChange;
  const hasChange = onChange !== undefined;
  const all = useMemo<AnyLexicalExtensionArgument[]>(
    () => [
      ...(extensions ?? []),
      ...(readOnly
        ? [ReadOnlyExtension]
        : hasChange
          ? [createSaveExtension(next => changed.current?.(next), changeDelay)]
          : []),
    ],
    // A new document takes a new extension: a change waiting on the old one is dropped with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [extensions, readOnly, hasChange, changeDelay, documentKey],
  );
  return (
    <Box
      data-docs-editor=""
      sx={
        height === undefined
          ? undefined
          : { '& .editor-scroller': { height, overflowY: 'auto' } }
      }
    >
      <LexicalProvider key={documentKey}>
        <Suspense fallback={fallback}>
          <Editor
            id={id}
            serviceManager={serviceManager}
            initialEditorState={state}
            collaboration={collaboration}
            extensions={all}
            blocks={blocks}
            runtimeEnabled={runtimeEnabled}
            lite={lite}
          />
        </Suspense>
      </LexicalProvider>
    </Box>
  );
};

export default DocEditor;
