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
 * An example opened as itself is read-only: its editor is not editable, it
 * saves nothing, and its header offers to make a copy of it instead.
 *
 * The header exports the document as its YAML spec (or the section the
 * cursor is in) and imports one, replacing the document or adding to its
 * end: see `spec`.
 *
 * The editor is loaded on first use: importing the plugin does not pull the
 * whole editor — Lexical, the Jupyter stack, Excalidraw — into a host that
 * never opens a document.
 *
 * @module plugin/DocsView
 */

import type { ChangeEvent, JSX } from 'react';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  $getNearestNodeFromDOMNode,
  $getSelection,
  $isNodeSelection,
  $isRangeSelection,
  $isRootNode,
  CLICK_COMMAND,
  COMMAND_PRIORITY_LOW,
  defineExtension,
  type AnyLexicalExtensionArgument,
  type EditorState,
  type LexicalNode,
} from 'lexical';
import { mergeRegister } from '@lexical/utils';
import { Button, Flash, Label, Spinner, Text } from '@primer/react';
import {
  DownloadIcon,
  RepoForkedIcon,
  UploadIcon,
} from '@primer/octicons-react';
import {
  Box,
  SplitButton,
  type SplitButtonOption,
} from '@datalayer/primer-addons';
import { LexicalProvider } from '../context/LexicalContext';
import {
  beginNewDoc,
  docId,
  isExampleDoc,
  replaceDoc,
  useDocsState,
  useOpenDoc,
  type DocContent,
} from './store';
import {
  documentYaml,
  importIntoDoc,
  sectionYaml,
  specFileName,
  sectionAt,
  type DocImportWay,
} from './spec';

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
  const extension = defineExtension({
    name: '@datalayer/docs/plugin/Tracker',
    register: editor =>
      mergeRegister(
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
      ),
  });
  return {
    extension,
    content: (): DocContent | undefined =>
      latest?.toJSON() as unknown as DocContent | undefined,
    block: (): number | undefined => block,
  };
};

/** Hand the reader a file, as their browser downloads one. */
const download = (name: string, text: string): void => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/yaml' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
};

const EXPORT_OPTIONS: SplitButtonOption[] = [
  {
    value: 'document',
    label: 'Export',
    icon: DownloadIcon,
    description: 'The whole document, as its YAML spec',
  },
  {
    value: 'section',
    label: 'Export this section',
    icon: DownloadIcon,
    description: 'The section the cursor is in (or last clicked), alone',
    action: true,
  },
];

const importOptions = (disabled: boolean): SplitButtonOption[] => [
  {
    value: 'replace',
    label: 'Import',
    icon: UploadIcon,
    description: 'Replace the whole document with a document export',
    disabled,
  },
  {
    value: 'append',
    label: 'Add its content',
    icon: UploadIcon,
    description: "Add a document export's blocks at the end",
    action: true,
    disabled,
  },
  {
    value: 'section',
    label: 'Add a section',
    icon: UploadIcon,
    description: 'Add a section export at the end',
    action: true,
    disabled,
  },
];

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
  const example = open ? isExampleDoc(open) : false;
  const tracker = useMemo(() => createDocTracker(), [id, revision]);
  const extensions = useMemo<AnyLexicalExtensionArgument[]>(
    () =>
      !id
        ? []
        : example
          ? [ReadOnlyExtension, tracker.extension]
          : [
              tracker.extension,
              createSaveExtension(content => {
                void replaceDoc(id, { content }, { revision }).catch(error =>
                  console.error(`[docs] ${id} was not saved`, error),
                );
              }),
            ],
    [id, revision, example, tracker],
  );
  const [problem, setProblem] = useState<string>();
  // What went wrong belongs to the document it went wrong on.
  useEffect(() => setProblem(undefined), [id]);
  const file = useRef<HTMLInputElement>(null);
  const way = useRef<DocImportWay>('replace');
  if (!open || !id) {
    return null;
  }
  const content = (): DocContent => tracker.content() ?? open.content;
  const exportAs = (what: string): void => {
    try {
      if (what === 'section') {
        const at = tracker.block();
        if (at === undefined) {
          throw new Error(
            'Which section? Put the cursor in it, or click it, then export it.',
          );
        }
        const current = content();
        download(
          specFileName(id, sectionAt(current, at).title),
          sectionYaml(current, at),
        );
      } else {
        download(specFileName(id), documentYaml(open.title, content()));
      }
      setProblem(undefined);
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  const importAs = (next: string): void => {
    way.current = next as DocImportWay;
    file.current?.click();
  };
  const onFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (!chosen) {
      return;
    }
    void chosen
      .text()
      .then(text => importIntoDoc(id, text, way.current, content()))
      .then(() => setProblem(undefined))
      .catch((error: Error) => setProblem(error.message));
  };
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
      <Box
        sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}
      >
        <Text as="h2" sx={{ fontSize: 3, fontWeight: 'bold', m: 0, flex: 1 }}>
          {open.title}
        </Text>
        {example && (
          <>
            <Label variant="accent">Example, read-only</Label>
            <Button
              size="small"
              variant="primary"
              leadingVisual={RepoForkedIcon}
              onClick={() => beginNewDoc(open.slug)}
            >
              Make a copy
            </Button>
          </>
        )}
        <SplitButton
          size="small"
          aria-label="Export"
          menuLabel="Export options"
          options={EXPORT_OPTIONS}
          onRun={exportAs}
          onSelect={exportAs}
        />
        <SplitButton
          size="small"
          aria-label="Import"
          menuLabel="Import options"
          options={importOptions(example)}
          disabled={example}
          onRun={importAs}
          onSelect={importAs}
        />
        <input
          ref={file}
          type="file"
          accept=".yaml,.yml,.json,application/yaml,application/json,text/yaml"
          hidden
          aria-label="Document file to import"
          onChange={onFile}
        />
      </Box>
      {example && (
        <Text sx={{ color: 'fg.muted', fontSize: 1 }}>
          An example, to read: Make a copy to edit it as your own document.
        </Text>
      )}
      {problem && <Flash variant="danger">{problem}</Flash>}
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
