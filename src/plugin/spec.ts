/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A document as a file, to export and import.
 *
 * A whole document is exported as its `.docs` file (`<id>.docs`: the JSON
 * the store keeps, its `title` beside its `content`; see `embed/docsFile`).
 * A section is exported as a YAML spec, and a document may be imported from
 * one too. A spec is the document's own serialized form, its Lexical editor
 * state, with what it is and its title:
 *
 * ```yaml
 * kind: document        # or section: one section of a document
 * title: Research notes
 * content:
 *   root: { type: root, children: [ ...blocks ] }
 * ```
 *
 * A section is a top-level block and what it contains: from a heading to the
 * next heading of the same level or above, or the block alone when no heading
 * comes before it. Its spec is a document whose root holds those blocks only.
 *
 * A file is read as YAML, so a JSON one reads too; one that names no `kind`
 * and holds a document (a `.docs` file) is a document. Each way of importing
 * takes one kind, and refuses the other with a sentence saying which way does.
 *
 * @module plugin/spec
 */

import { parse, stringify } from 'yaml';
import { DOCS_FILE_EXTENSION, serializeDocsFile } from '../embed/docsFile';
import {
  docById,
  isDocContent,
  plainText,
  refuseExample,
  replaceDoc,
  type DocContent,
  type DocEntry,
} from './store';

/** What a spec file holds: a whole document, or one section of one. */
export type DocSpecKind = 'document' | 'section';

export type DocSpec = {
  kind: DocSpecKind;
  title: string;
  content: DocContent;
};

/** How an imported file joins the open document. */
export type DocImportWay =
  /** It replaces the whole document: a document export. */
  | 'replace'
  /** Its blocks are added at the end: a document export. */
  | 'append'
  /** Its section is added at the end: a section export. */
  | 'section';

/** One block of an editor state, as the editor serializes it. */
type Block = { type?: unknown; tag?: unknown; [key: string]: unknown };

const blocksOf = (content: DocContent): Block[] =>
  (Array.isArray(content.root.children)
    ? content.root.children
    : []) as Block[];

/** A heading's level, 1 for `h1`; none for a block that is not a heading. */
const headingLevel = (block: Block | undefined): number | undefined => {
  if (block?.type !== 'heading' || typeof block.tag !== 'string') {
    return undefined;
  }
  const level = Number(block.tag.replace(/^h/, ''));
  return Number.isInteger(level) && level > 0 ? level : undefined;
};

const blockText = (block: Block): string =>
  plainText({ root: { type: 'root', children: [block] } }).trim();

/** The section holding the top-level block at `index`. */
export type DocSection = {
  /** Its heading's text, or its block's first line. */
  title: string;
  /** Where it starts and ends (exclusive) among the root's blocks. */
  start: number;
  end: number;
  blocks: unknown[];
};

/**
 * The section of `content` holding its top-level block at `index`: from the
 * nearest heading at or before it to the next heading of the same level or
 * above, else the block alone. Refused when there is no such block.
 */
export const sectionAt = (content: DocContent, index: number): DocSection => {
  const blocks = blocksOf(content);
  if (!Number.isInteger(index) || index < 0 || index >= blocks.length) {
    throw new Error(
      `There is no block ${index} in this document: it has ${blocks.length}.`,
    );
  }
  let start = index;
  while (start >= 0 && headingLevel(blocks[start]) === undefined) {
    start -= 1;
  }
  if (start < 0) {
    const block = blocks[index];
    return {
      title: blockText(block).split('\n')[0] || 'Section',
      start: index,
      end: index + 1,
      blocks: [block],
    };
  }
  const level = headingLevel(blocks[start])!;
  let end = start + 1;
  while (end < blocks.length) {
    const next = headingLevel(blocks[end]);
    if (next !== undefined && next <= level) {
      break;
    }
    end += 1;
  }
  return {
    title: blockText(blocks[start]) || 'Section',
    start,
    end,
    blocks: blocks.slice(start, end),
  };
};

/** `content` with these blocks under its root, the root's own fields kept. */
const withBlocks = (content: DocContent, blocks: unknown[]): DocContent => ({
  ...content,
  root: { ...content.root, children: blocks },
});

const toYaml = (spec: DocSpec): string => stringify(spec, { lineWidth: 0 });

/** The spec of a whole document, as YAML. */
export const documentYaml = (title: string, content: DocContent): string =>
  toYaml({ kind: 'document', title, content });

/** A whole document as its `.docs` file: what *Export* downloads, and the store keeps. */
export const documentFile = (title: string, content: DocContent): string =>
  serializeDocsFile({ title, content });

/** The spec of the section holding the top-level block at `index`, as YAML. */
export const sectionYaml = (content: DocContent, index: number): string => {
  const section = sectionAt(content, index);
  return toYaml({
    kind: 'section',
    title: section.title,
    content: withBlocks(content, section.blocks),
  });
};

/** A file name from a document's id (`collection/slug` reads `collection-slug`): `<id>.docs`, or a section's `<id>.<section>.section.yaml`. */
export const specFileName = (id: string, section?: string): string => {
  const base = id.replace(/[^A-Za-z0-9._-]+/g, '-');
  if (section === undefined) {
    return `${base}${DOCS_FILE_EXTENSION}`;
  }
  const part =
    section
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'section';
  return `${base}.${part}.section.yaml`;
};

/**
 * A spec file's text, read and checked: YAML (or JSON) holding a `kind`, a
 * `title` and a `content` that is an editor state with blocks. Refused with
 * a sentence saying what is wrong.
 */
export const parseDocSpec = (text: string): DocSpec => {
  let value: unknown;
  try {
    value = parse(text);
  } catch (error) {
    throw new Error(
      `This file is not YAML or JSON: ${(error as Error).message.split('\n')[0]}`,
    );
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(
      'This file is not a document export: it should hold `kind`, `title` and `content`.',
    );
  }
  const said = value as Record<string, unknown>;
  // A `.docs` file names no kind: the stored document, or its editor state alone.
  const { kind, title, content } =
    said.kind !== undefined
      ? said
      : isDocContent(said)
        ? { kind: 'document', title: undefined, content: said }
        : { ...said, kind: 'document' };
  if (kind !== 'document' && kind !== 'section') {
    throw new Error(
      'This file is not a document export: its `kind` should be `document` or `section`.',
    );
  }
  if (title !== undefined && typeof title !== 'string') {
    throw new Error("The file's `title` should be text.");
  }
  if (!isDocContent(content)) {
    throw new Error(
      "The file's `content` is not a document: it should be an editor state, with a `root`.",
    );
  }
  const children = content.root.children;
  if (!Array.isArray(children)) {
    throw new Error("The file's `content.root` has no `children`: no blocks.");
  }
  const bad = children.findIndex(
    child =>
      !child ||
      typeof child !== 'object' ||
      typeof (child as Block).type !== 'string',
  );
  if (bad >= 0) {
    throw new Error(
      `Block ${bad + 1} of the file is not a block: each one is an object with a \`type\`.`,
    );
  }
  if (children.length === 0) {
    throw new Error('The file holds no blocks: there is nothing to import.');
  }
  return { kind, title: title?.trim() ?? '', content };
};

/**
 * What the open document becomes when a file is imported in one of the ways:
 * its title (a replacing document's, when it has one) and its content.
 * Refused, with a sentence, when the file does not fit the way.
 */
export const importDocSpec = (
  current: { title: string; content: DocContent },
  text: string,
  way: DocImportWay,
): { title: string; content: DocContent } => {
  const spec = parseDocSpec(text);
  if (way === 'section') {
    if (spec.kind !== 'section') {
      throw new Error(
        'This file is a whole document, not one section: Import replaces the document with it, Add its content adds its blocks at the end.',
      );
    }
  } else if (spec.kind !== 'document') {
    throw new Error(
      'This file is one section, not a whole document: Add a section adds it at the end.',
    );
  }
  if (way === 'replace') {
    return { title: spec.title || current.title, content: spec.content };
  }
  return {
    title: current.title,
    content: withBlocks(current.content, [
      ...blocksOf(current.content),
      ...blocksOf(spec.content),
    ]),
  };
};

/**
 * Import a spec file into a document, by id, in one of the ways, and save it.
 * `current` is what the document holds now when its editor is ahead of the
 * catalog (a change not saved yet); else the catalog's copy is read. An
 * example is refused, as every write to one is.
 */
export const importIntoDoc = async (
  id: string,
  text: string,
  way: DocImportWay,
  current?: DocContent,
): Promise<DocEntry> => {
  const entry = docById(id);
  if (!entry) {
    throw new Error(`There is no document ${id}.`);
  }
  refuseExample(entry);
  const next = importDocSpec(
    { title: entry.title, content: current ?? entry.content },
    text,
    way,
  );
  return replaceDoc(id, next);
};
