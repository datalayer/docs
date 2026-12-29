/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * `@datalayer/docs/lib/plugin` — documents in any Reactor shell.
 *
 * The plugin adds three things to a host built on `@datalayer/reactor`:
 *
 * - **a list** of every document the catalog knows, in the sidebar slot,
 *   with a "New document" button;
 * - **a view** that shows the open document in the package's `Editor`, in
 *   the main slot, and joins the shell's view selector as "Docs". Its header
 *   draws what plugins contribute to `DocActions` (`DocsToolbarPlugin` brings
 *   Export, Import and Make a copy), and its editor's insert menus offer the
 *   blocks plugins contribute to `DocBlocks`;
 * - **commands**: show the list, new, open and delete — so a palette, a
 *   keyboard or an agent drives the documents without a mouse — and the
 *   plugin's data as commands too (list, read, create, replace, delete),
 *   each answering with a value. What an agent may call is declared as one
 *   `AgentTools` bundle, by this plugin.
 *
 * Where documents come from is not the plugin's business: a host registers
 * them (`registerDocs`), another plugin contributes them (`DocCatalog`), or a
 * backend lists them (`backendUrl`, which is also where they are saved).
 * And it opens the documents of the reader's spaces: it contributes an opener
 * for `document` artifacts to the reactor's `ArtifactOpeners` point, which
 * the spaces plugin hands an artifact to. Given the spaces' rooms (`spaces`),
 * such a document is edited in its room, with whoever else has it open;
 * without them every change is saved back to the space.
 *
 * @module plugin
 */

import type { JSX } from 'react';
import {
  AgentTools,
  ArtifactOpeners,
  configurePlugin,
  contribution,
  definePlugin,
  type ArtifactOpener,
  type PlatformInput,
} from '@datalayer/reactor';
import type { ReactorReactOutput } from '@datalayer/reactor/react';
import { DocList } from './DocList';
import { DocsView } from './DocsView';
import { NewDocDialog } from './NewDocDialog';
import { DocActions, DocBlocks, DocCatalog, ShellView } from './points';
import { DocsToolbarPlugin } from './toolbar';
import { DocsSharePlugin } from './share';
import type { DocsCollaboration } from '../collaboration/localServer';
import type { SpaceDocsCollaboration } from '../collaboration/spaceRooms';
import { DOCS_COMMANDS, DOCS_DATA_COMMANDS } from './commands';
import { DOCS_AGENT_TOOLS } from './agentTools';
import {
  DOC_EXAMPLES,
  addDoc,
  beginNewDoc,
  closeDoc,
  configureDocsBackend,
  configureDocsCollaboration,
  configureDocsKernel,
  configureDocsSpaces,
  docById,
  docId,
  getDocsState,
  isDocContent,
  listDocs,
  loadDocsFromBackend,
  openDoc,
  openSpaceDoc,
  plainText,
  readableContent,
  removeDoc,
  replaceDoc,
  type DocContent,
  type DocEntry,
} from './store';

export const DOCS_PLUGIN_NAME = '@datalayer/docs';

/** What the docs plugin opens of a space: its documents, in their room or saved back as they change. */
export const DOCS_ARTIFACT_OPENER: ArtifactOpener = {
  types: ['document'],
  label: 'Open in Docs',
  octicon: 'note',
  open: async request => {
    await openSpaceDoc(request);
  },
};

/** What a document is to an agent choosing one. */
export type DocSummary = {
  id: string;
  collection: string;
  slug: string;
  title: string;
};

export const docSummary = (entry: DocEntry): DocSummary => ({
  id: docId(entry),
  collection: entry.collection,
  slug: entry.slug,
  title: entry.title,
});

const textOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

/** The example asked for, by id, or none; anything else than an id is refused. */
const exampleOf = (value: unknown): string | undefined => {
  if (value === undefined || value === null) {
    return undefined;
  }
  const id = textOf(value);
  if (!id) {
    throw new Error(
      `\`example\` must be the id of an example: ${DOC_EXAMPLES.map(example => example.id).join(', ')}.`,
    );
  }
  return id;
};

const idOf = (argument: { id?: unknown } | undefined): string => {
  const id = textOf(argument?.id);
  if (!id) {
    throw new Error(
      'Which document? Pass its `id`, as listed by docs_list_docs.',
    );
  }
  return id;
};

const existingDoc = (id: string): DocEntry => {
  const entry = docById(id);
  if (!entry) {
    throw new Error(`There is no document ${id}.`);
  }
  return entry;
};

const contentOf = (value: unknown): DocContent | undefined => {
  const parsed = typeof value === 'string' ? JSON.parse(value) : value;
  if (parsed === undefined || parsed === null) {
    return undefined;
  }
  if (!isDocContent(parsed)) {
    throw new Error(
      '`content` must be a Lexical editor state: an object with a `root`.',
    );
  }
  return parsed;
};

/** What a screen command answers: it ran, or why it could not. */
type Outcome = { ok: boolean; error?: string; [key: string]: unknown };

export type DocsPluginConfig = {
  /** Where the list renders. */
  listSlot: string;
  /** Its place among that slot's components; lower first. */
  listOrder: number;
  /** Where the open document renders. */
  slot: string;
  /** Where the dialog mounts; a slot the host renders once, at the root. */
  dialogSlot: string;
  /** The Reactor backend serving `/documents`, or none for a catalog-only host. */
  backendUrl?: string;
  /** Run the documents' cells on a kernel in the browser (Pyodide) rather than a server's. */
  browserKernel: boolean;
  /**
   * What makes the backend's documents rooms, edited with others: the door
   * of a document, who the reader is, and the links when the host makes
   * them (`localDocsCollaboration` for `datalayer docs server`). Without it
   * every document is edited alone and saved through the backend.
   */
  collaboration?: DocsCollaboration;
  /**
   * What makes the documents of a space rooms: the door of a document on the
   * space's service and who is signed in (`datalayerDocsCollaboration` for
   * the Datalayer spaces). With it a document of that source opens in its
   * room or not at all; without it, it is a copy saved back to its space.
   */
  spaces?: SpaceDocsCollaboration;
  /** Whether to contribute a "Docs" view to the shell's selector. */
  shellView: boolean;
  /** Its place in the selector. */
  shellViewOrder: number;
  /** Keystrokes. Empty disables one. */
  keybindings: Record<keyof typeof DOCS_COMMANDS, string>;
};

export const DocsPlugin = definePlugin<
  DocsPluginConfig,
  unknown,
  ReactorReactOutput
>({
  name: DOCS_PLUGIN_NAME,
  version: '1.0.17',
  displayName: 'Docs',
  description:
    'Rich documents with live Jupyter cells: list them, open one, make a new one.',
  octicon: 'file',
  emoji: '\u{1F4C4}',
  config: {
    listSlot: 'sidebar',
    listOrder: 0,
    slot: 'main',
    dialogSlot: 'root',
    backendUrl: undefined,
    browserKernel: false,
    collaboration: undefined,
    spaces: undefined,
    shellView: true,
    shellViewOrder: 30,
    keybindings: {
      list: 'Mod+Shift+O',
      create: 'Mod+Alt+D',
      // Open and delete take an argument, which a keystroke cannot carry.
      open: '',
      remove: '',
    },
  },
  contributionPoints: [DocCatalog, DocActions, DocBlocks],
  contributes: [
    contribution(AgentTools, DOCS_AGENT_TOOLS, { id: 'docs' }),
    // The documents of a space, opened here: see `openSpaceDoc`.
    contribution(ArtifactOpeners, DOCS_ARTIFACT_OPENER, { id: 'docs' }),
  ],
  register: ({ config, registerCommand }) => {
    const undo = [
      registerCommand<void, Outcome>({
        id: DOCS_COMMANDS.list,
        name: 'Show the documents',
        description: 'Close the open document and show the list',
        category: 'Docs',
        emoji: '\u{1F4C4}',
        keybinding: config.keybindings.list || undefined,
        execute: () => {
          closeDoc();
          return { ok: true, docs: listDocs().map(docSummary) };
        },
      }),
      registerCommand<{ example?: string } | undefined, Outcome>({
        id: DOCS_COMMANDS.create,
        name: 'New document',
        description:
          'Start a document from a title, from the starter or an example',
        category: 'Docs',
        emoji: '✨',
        keybinding: config.keybindings.create || undefined,
        execute: argument => {
          try {
            beginNewDoc(exampleOf(argument?.example));
          } catch (error) {
            return { ok: false, error: (error as Error).message };
          }
          return { ok: true };
        },
      }),
      registerCommand<{ id?: string } | undefined, Outcome>({
        id: DOCS_COMMANDS.open,
        name: 'Open a document',
        description: 'Open a document by id: `collection/slug` or `slug`',
        category: 'Docs',
        keybinding: config.keybindings.open || undefined,
        execute: argument => {
          const id = textOf(argument?.id);
          if (!id) {
            return {
              ok: false,
              error:
                'Which document? Pass its `id`, as listed by docs_list_docs.',
            };
          }
          if (!docById(id)) {
            return { ok: false, error: `There is no document ${id}.` };
          }
          openDoc(id);
          return { ok: true, id };
        },
      }),
      registerCommand<{ id?: string } | undefined, Outcome>({
        id: DOCS_COMMANDS.remove,
        name: 'Delete the document',
        description: 'Remove the open document, or the one named',
        category: 'Docs',
        keybinding: config.keybindings.remove || undefined,
        execute: async argument => {
          const id = textOf(argument?.id) ?? getDocsState().selected;
          if (!id) {
            return {
              ok: false,
              error: 'No document is open, and none was named.',
            };
          }
          return (await removeDoc(id))
            ? { ok: true, id }
            : { ok: false, error: `There is no document ${id}.` };
        },
      }),
      registerCommand<void, DocSummary[]>({
        id: DOCS_DATA_COMMANDS.listDocs,
        name: 'List the documents',
        description: 'Every document in the catalog: id and title',
        category: 'Docs',
        execute: () => listDocs().map(docSummary),
      }),
      registerCommand<
        { id: string } | undefined,
        DocSummary & { content: DocContent; text: string }
      >({
        id: DOCS_DATA_COMMANDS.getDoc,
        name: 'Read a document',
        description: "A document's title, editor state and text, by id",
        category: 'Docs',
        execute: argument => {
          const entry = existingDoc(idOf(argument));
          const content = readableContent(entry);
          return {
            ...docSummary(entry),
            content,
            text: plainText(content),
          };
        },
      }),
      registerCommand<
        | {
            slug?: string;
            title?: string;
            collection?: string;
            content?: unknown;
            example?: string;
          }
        | undefined,
        DocSummary
      >({
        id: DOCS_DATA_COMMANDS.createDoc,
        name: 'Create a document',
        description:
          'A document under a slug, from a title and content or an example, opened',
        category: 'Docs',
        execute: async argument => {
          const slug = textOf(argument?.slug);
          if (!slug) {
            throw new Error("Pass a `slug`: the document's address.");
          }
          return docSummary(
            await addDoc({
              slug,
              title: textOf(argument?.title) ?? slug,
              collection: textOf(argument?.collection),
              content: contentOf(argument?.content),
              example: exampleOf(argument?.example),
            }),
          );
        },
      }),
      registerCommand<
        { id: string; title?: string; content: unknown } | undefined,
        DocSummary
      >({
        id: DOCS_DATA_COMMANDS.updateDoc,
        name: 'Replace a document',
        description: "A document's title and content, by id",
        category: 'Docs',
        execute: async argument => {
          const id = idOf(argument);
          existingDoc(id);
          const content = contentOf(argument?.content);
          if (!content) {
            throw new Error(
              'Pass the `content`: the whole Lexical editor state.',
            );
          }
          return docSummary(
            await replaceDoc(id, { title: textOf(argument?.title), content }),
          );
        },
      }),
      registerCommand<{ id: string } | undefined, { ok: true; id: string }>({
        id: DOCS_DATA_COMMANDS.deleteDoc,
        name: 'Delete a document now',
        description: 'Remove a document by id. Irreversible.',
        category: 'Docs',
        execute: async argument => {
          const id = idOf(argument);
          if (!(await removeDoc(id))) {
            throw new Error(`There is no document ${id}.`);
          }
          return { ok: true, id };
        },
      }),
    ];
    return () => undo.forEach(fn => fn());
  },
  build: ({ config, contribute }) => {
    if (config.shellView) {
      contribute(
        ShellView,
        { id: 'docs', title: 'Docs', order: config.shellViewOrder },
        { id: 'docs-view' },
      );
    }
    // Configured here rather than in `register`: the platform builds every
    // startup plugin before it registers any, and the fetch needs the address.
    configureDocsBackend(config.backendUrl);
    configureDocsKernel(config.browserKernel);
    configureDocsCollaboration(config.collaboration);
    configureDocsSpaces(config.spaces);
    void loadDocsFromBackend();
    return {
      components: [
        {
          id: 'docs-list',
          slot: config.listSlot,
          order: config.listOrder,
          Component: DocList as () => JSX.Element,
        },
        {
          id: 'docs-view',
          slot: config.slot,
          Component: DocsView as () => JSX.Element | null,
        },
        {
          id: 'docs-dialogs',
          slot: config.dialogSlot,
          Component: NewDocDialog as () => JSX.Element | null,
        },
      ],
    };
  },
});

/**
 * What a shell installs for documents: the docs plugin (the list, the open
 * document, the dialog, the commands) and the plugin of the open document's
 * header (Export, Import and Make a copy, as commands and entries of
 * `DocActions`). `DocsPlugin` alone shows a document with no header button.
 * With a collaboration that makes links, the Share button joins the header.
 */
export const docsShellPlugins = (
  config: Partial<DocsPluginConfig> = {},
): PlatformInput[] => [
  configurePlugin(DocsPlugin, config),
  DocsToolbarPlugin,
  ...(config.collaboration?.links ? [DocsSharePlugin] : []),
];

export {
  DocActions,
  DocBlocks,
  DocCatalog,
  ShellView,
  type DocAction,
  type DocActionResult,
  type DocActionTarget,
} from './points';
export {
  checkDocBlocks,
  docBlockExtensions,
  docBlockMatches,
  type DocBlock,
} from '../context/DocBlocksContext';
export * from './toolbar';
export * from './share';
export {
  getOpenDocEditor,
  setOpenDocEditor,
  type OpenDocEditor,
} from './openEditor';
export { DOCS_COMMANDS, DOCS_DATA_COMMANDS } from './commands';
export { DOCS_AGENT_TOOLS } from './agentTools';
export { DocList } from './DocList';
export {
  DocsView,
  docHeaderItems,
  type DocHeaderEntry,
  type DocHeaderItem,
  ReadOnlyExtension,
  createDocTracker,
  createSaveExtension,
  SAVE_DELAY_MS,
  useDocBlocks,
} from './DocsView';
export { NewDocDialog } from './NewDocDialog';
export * from './store';
export * from './spec';
export default DocsPlugin;
