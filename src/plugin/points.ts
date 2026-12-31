/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The contribution points the docs plugin opens and the one it joins.
 *
 * @module plugin/points
 */

import { defineContributionPoint } from '@datalayer/reactor';
import type { DocBlock } from '../context/DocBlocksContext';
import type { DocEntry } from './store';

/**
 * Where other plugins hand in documents: folded into the catalog while the
 * contribution stands. A host can also call `registerDocs` directly.
 */
export const DocCatalog = defineContributionPoint<DocEntry>(
  'datalayer.docs.catalog',
);

/**
 * `datalayer.docs.block`: the blocks plugins add to the editor's insert
 * menus (the `/` menu and the toolbar's *Insert*), after the editor's own.
 * A block is a record: its title, the words that find it, an octicon, the
 * Lexical extensions it needs (its node, its command) and what inserting it
 * does. The docs view reads the point and hands the blocks to the editor,
 * which is rebuilt with their extensions; a block leaves the menus with the
 * plugin that contributed it.
 */
export const DocBlocks = defineContributionPoint<DocBlock>(
  'datalayer.docs.block',
);

/** The document a header is drawn for: what an entry is shown or left out by. */
export type DocActionTarget = {
  id: string;
  entry: DocEntry;
  /** Whether it is an example shown as itself, read-only. */
  example: boolean;
};

/**
 * An entry of the open document's header, naming a Reactor command by id:
 * the command gives the entry its name, its description and its octicon,
 * and whether it can run now (`isEnabled`). Entries are drawn in `order`.
 *
 * An entry with a `menu` joins the split button of that name: the first one
 * is what the button runs, the others are its menu. Without one, it is a
 * button of its own. An entry asking for a `file` has the header pick one
 * and hand the command `{ file: { name, text } }`.
 */
export type DocAction = {
  /** The Reactor command the entry runs: on the open document. */
  command: string;
  /** The split button it is in, by its name (`Export`). */
  menu?: string;
  /** What the entry reads, in place of the command's name. */
  label?: string;
  /** A button of its own in the accent colour. */
  primary?: boolean;
  /** The file the command needs: what the picker accepts, and what a screen reader calls it. */
  file?: { accept: string; label: string };
  /** Whether the entry is in the header of this document; always, when absent. */
  shown?: (doc: DocActionTarget) => boolean;
};

/** What a header command answers: `message` is said under the header. */
export type DocActionResult = { ok: true; message?: string };

/**
 * `datalayer.docs.action`: the entries of the open document's header, naming
 * Reactor commands. The header has no button of its own: `DocsToolbarPlugin`
 * contributes Export, Import and Make a copy, and another plugin adds its own
 * the same way.
 */
export const DocActions = defineContributionPoint<DocAction>(
  'datalayer.docs.action',
);

/**
 * The reactor shell's view point, by id (`@datalayer/reactor-shell` declares
 * it as `reactor.shell.view`), so this plugin contributes a "Docs" view to
 * whichever shell is mounted without depending on the shell package.
 */
export const ShellView = defineContributionPoint<{
  id: string;
  title: string;
  order?: number;
}>('reactor.shell.view');
