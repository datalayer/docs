/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The open document's header, as a plugin: every button of it is a Reactor
 * command (so a palette, a keyboard or an agent runs it too) and an entry of
 * the `datalayer.docs.action` point, which the header draws. Another plugin
 * adds its own button the same way; this one off, the header has none.
 *
 * - *Export*: the document as its `.docs` file, or the section the cursor
 *   is in as a YAML spec;
 * - *Import*: a spec in place of the document, its blocks added at the end,
 *   or a section added at the end;
 * - *Make a copy*, for an example shown as itself, read-only.
 *
 * Each command acts on the document that is open.
 *
 * @module plugin/toolbar
 */

import { contribution, definePlugin } from '@datalayer/reactor';
import { DOCS_FILE_MEDIA_TYPE } from '../embed/docsFile';
import { DocActions, type DocActionResult } from './points';
import { getOpenDocEditor } from './openEditor';
import {
  beginNewDoc,
  docById,
  docId,
  getDocsState,
  isExampleDoc,
  isViewOnlyDoc,
  type DocContent,
  type DocEntry,
} from './store';
import {
  documentFile,
  importIntoDoc,
  sectionAt,
  sectionYaml,
  specFileName,
  type DocImportWay,
} from './spec';

/** The name of the plugin of the open document's header. */
export const DOCS_TOOLBAR_PLUGIN_NAME = '@datalayer/docs/toolbar';

/** The commands of the open document's header. */
export const DOCS_TOOLBAR_COMMANDS = {
  exportDocument: 'docs.export',
  exportSection: 'docs.exportSection',
  importDocument: 'docs.import',
  importContent: 'docs.importContent',
  importSection: 'docs.importSection',
  copyExample: 'docs.copyExample',
} as const;

/** What an import reads: a `.docs` file, or a spec as YAML or JSON. */
export const DOC_IMPORT_ACCEPT =
  '.docs,.yaml,.yml,.json,application/yaml,application/json,text/yaml';

/** A file handed to an import command: its name, and its text. */
export type DocImportFile = { name: string; text: string };

type ImportArgument = { file?: DocImportFile } | undefined;

/** The document that is open, and what it holds now; refused when none is. */
const opened = (): { id: string; entry: DocEntry; content: DocContent } => {
  const id = getDocsState().selected;
  const entry = id === undefined ? undefined : docById(id);
  if (id === undefined || !entry) {
    throw new Error('No document is open.');
  }
  return {
    id: docId(entry),
    entry,
    // The editor is ahead of the catalog while a save waits.
    content: getOpenDocEditor(docId(entry))?.content() ?? entry.content,
  };
};

/** Hand the reader a file, as their browser downloads one. */
const download = (name: string, type: string, text: string): void => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
};

/** Ask for a file; nothing when the picker is closed without one. */
const pickFile = (): Promise<DocImportFile | undefined> =>
  new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = DOC_IMPORT_ACCEPT;
    input.addEventListener('cancel', () => resolve(undefined));
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(undefined);
      } else {
        file.text().then(text => resolve({ name: file.name, text }), reject);
      }
    });
    input.click();
  });

/** Import a spec into the open document one way: the file handed in, or one asked for. */
const importAs = async (
  way: DocImportWay,
  argument: ImportArgument,
): Promise<DocActionResult> => {
  const { id, content } = opened();
  const file = argument?.file ?? (await pickFile());
  if (!file) {
    return { ok: true };
  }
  await importIntoDoc(id, file.text, way, content);
  return { ok: true };
};

/** Whether the open document takes changes: an example does not, nor one open to view only. */
const editable = (): boolean => {
  const { id, entry } = opened();
  return !isExampleDoc(entry) && !isViewOnlyDoc(id);
};

const IMPORT_FILE = {
  accept: DOC_IMPORT_ACCEPT,
  label: 'Document file to import',
};

/**
 * The plugin of the open document's header: its commands, and their entries
 * at `datalayer.docs.action`.
 */
export const DocsToolbarPlugin = definePlugin({
  name: DOCS_TOOLBAR_PLUGIN_NAME,
  version: '1.0.0',
  displayName: 'Docs: document header',
  description: 'Export, Import and Make a copy, above the open document.',
  octicon: 'download',
  commands: [
    {
      id: DOCS_TOOLBAR_COMMANDS.exportDocument,
      name: 'Export the document',
      description: 'The whole document, as its .docs file',
      octicon: 'download',
      category: 'Docs',
      execute: (): DocActionResult => {
        const { id, entry, content } = opened();
        download(
          specFileName(id),
          DOCS_FILE_MEDIA_TYPE,
          documentFile(entry.title, content),
        );
        return { ok: true };
      },
    },
    {
      id: DOCS_TOOLBAR_COMMANDS.exportSection,
      name: 'Export this section',
      description: 'The section the cursor is in (or last clicked), alone',
      octicon: 'download',
      category: 'Docs',
      execute: (): DocActionResult => {
        const { id, content } = opened();
        const at = getOpenDocEditor(id)?.block();
        if (at === undefined) {
          throw new Error(
            'Which section? Put the cursor in it, or click it, then export it.',
          );
        }
        download(
          specFileName(id, sectionAt(content, at).title),
          'text/yaml',
          sectionYaml(content, at),
        );
        return { ok: true };
      },
    },
    {
      id: DOCS_TOOLBAR_COMMANDS.importDocument,
      name: 'Import a document',
      description: 'Replace the whole document with a document export',
      octicon: 'upload',
      category: 'Docs',
      isEnabled: editable,
      execute: (argument: ImportArgument) => importAs('replace', argument),
    },
    {
      id: DOCS_TOOLBAR_COMMANDS.importContent,
      name: "Import a document's content",
      description: "Add a document export's blocks at the end",
      octicon: 'upload',
      category: 'Docs',
      isEnabled: editable,
      execute: (argument: ImportArgument) => importAs('append', argument),
    },
    {
      id: DOCS_TOOLBAR_COMMANDS.importSection,
      name: 'Import a section',
      description: 'Add a section export at the end',
      octicon: 'upload',
      category: 'Docs',
      isEnabled: editable,
      execute: (argument: ImportArgument) => importAs('section', argument),
    },
    {
      id: DOCS_TOOLBAR_COMMANDS.copyExample,
      name: 'Make a copy of the example',
      description: 'A document of your own, started from the example shown',
      octicon: 'repo-forked',
      category: 'Docs',
      isEnabled: () => isExampleDoc(opened().entry),
      execute: (): DocActionResult => {
        const { entry } = opened();
        if (!isExampleDoc(entry)) {
          throw new Error('The open document is not an example.');
        }
        beginNewDoc(entry.slug);
        return { ok: true };
      },
    },
  ],
  contributes: [
    contribution(
      DocActions,
      {
        command: DOCS_TOOLBAR_COMMANDS.copyExample,
        label: 'Make a copy',
        primary: true,
        shown: doc => doc.example,
      },
      { id: 'copy-example', order: 10 },
    ),
    contribution(
      DocActions,
      {
        command: DOCS_TOOLBAR_COMMANDS.exportDocument,
        menu: 'Export',
        label: 'Export',
      },
      { id: 'export-document', order: 20 },
    ),
    contribution(
      DocActions,
      { command: DOCS_TOOLBAR_COMMANDS.exportSection, menu: 'Export' },
      { id: 'export-section', order: 21 },
    ),
    contribution(
      DocActions,
      {
        command: DOCS_TOOLBAR_COMMANDS.importDocument,
        menu: 'Import',
        label: 'Import',
        file: IMPORT_FILE,
      },
      { id: 'import-document', order: 30 },
    ),
    contribution(
      DocActions,
      {
        command: DOCS_TOOLBAR_COMMANDS.importContent,
        menu: 'Import',
        label: 'Add its content',
        file: IMPORT_FILE,
      },
      { id: 'import-content', order: 31 },
    ),
    contribution(
      DocActions,
      {
        command: DOCS_TOOLBAR_COMMANDS.importSection,
        menu: 'Import',
        label: 'Add a section',
        file: IMPORT_FILE,
      },
      { id: 'import-section', order: 32 },
    ),
  ],
});

export default DocsToolbarPlugin;
