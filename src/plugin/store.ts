/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What the docs plugin remembers: the catalog of documents, which one is
 * open, and whether the "new document" dialog is up.
 *
 * A plain external store rather than React state, because commands run from
 * outside React — the palette, a keystroke, an agent — and the store is what
 * they change. Components subscribe with `useSyncExternalStore`.
 *
 * Documents come from three places and land in one catalog: a host registers
 * them (`registerDocs`), another plugin contributes them (`DocCatalog`), or a
 * backend lists them (`configureDocsBackend` + `loadDocsFromBackend`, which is
 * also where new and changed documents are saved: the `/documents` API of
 * `datalayer docs serve`, or of any Reactor host with `datalayer_docs`).
 *
 * @module plugin/store
 */

import { useSyncExternalStore } from 'react';
import starterDocument from './starterDocument.json';

/** A Lexical editor state, as the editor serializes it: `{ root: {...} }`. */
export type DocContent = {
  root: { type?: string; children?: unknown[]; [key: string]: unknown };
  [key: string]: unknown;
};

/** One document of the catalog. */
export type DocEntry = {
  /** The family it belongs to, or empty. */
  collection: string;
  slug: string;
  title: string;
  content: DocContent;
  /** Where it came from: the host, a contribution, the backend, this session. */
  source?: 'host' | 'contribution' | 'backend' | 'session';
  /**
   * How many times its content was replaced by something other than its editor
   * (a command, an agent): the editor starts again from each one.
   */
  revision?: number;
};

export type DocsState = {
  /** The id of the open document, or none — the list is shown instead. */
  selected?: string;
  /** Whether the "new document" dialog is on screen. */
  creating: boolean;
  /** Where documents are saved and loaded, when the plugin was given one. */
  backendUrl?: string;
  /** Whether the documents' cells run on a kernel in the browser (Pyodide). */
  browserKernel: boolean;
  /** The last thing the backend said that went wrong, for the list to show. */
  error?: string;
};

const INITIAL: DocsState = { creating: false, browserKernel: false };

let state: DocsState = INITIAL;
let catalog: Map<string, DocEntry> = new Map();
let entries: DocEntry[] = [];
const listeners = new Set<() => void>();

const emit = (): void => listeners.forEach(listener => listener());

const set = (patch: Partial<DocsState>): void => {
  state = { ...state, ...patch };
  emit();
};

const refreshEntries = (): void => {
  entries = [...catalog.values()].sort((a, b) =>
    docId(a).localeCompare(docId(b)),
  );
  emit();
};

/** `collection/slug`, or `slug` for a document of no family. */
export const docId = (entry: Pick<DocEntry, 'collection' | 'slug'>): string =>
  entry.collection ? `${entry.collection}/${entry.slug}` : entry.slug;

export const getDocsState = (): DocsState => state;

export const subscribeDocs = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useDocsState = (): DocsState =>
  useSyncExternalStore(subscribeDocs, getDocsState, getDocsState);

export const listDocs = (): DocEntry[] => entries;

export const useDocEntries = (): DocEntry[] =>
  useSyncExternalStore(subscribeDocs, listDocs, listDocs);

export const docById = (id: string): DocEntry | undefined => catalog.get(id);

export const useOpenDoc = (): DocEntry | undefined => {
  const { selected } = useDocsState();
  useDocEntries();
  return selected ? docById(selected) : undefined;
};

/** Add documents to the catalog; one already there under the same id is replaced. */
export const registerDocs = (
  docs: DocEntry[],
  source: DocEntry['source'] = 'host',
): void => {
  for (const doc of docs) {
    catalog.set(docId(doc), { ...doc, source: doc.source ?? source });
  }
  refreshEntries();
};

export const unregisterDoc = (id: string): boolean => {
  const removed = catalog.delete(id);
  if (removed) {
    if (state.selected === id) {
      state = { ...state, selected: undefined };
    }
    refreshEntries();
  }
  return removed;
};

export const openDoc = (id: string): void => set({ selected: id });
export const closeDoc = (): void => set({ selected: undefined });
export const beginNewDoc = (): void => set({ creating: true });
export const cancelNewDoc = (): void => set({ creating: false });
export const configureDocsKernel = (browserKernel: boolean): void =>
  set({ browserKernel });
export const configureDocsBackend = (backendUrl: string | undefined): void =>
  set({ backendUrl: backendUrl ? backendUrl.replace(/\/+$/, '') : undefined });

/** For tests, and a host that rebuilds its reactor. */
export const resetDocsState = (): void => {
  state = INITIAL;
  catalog = new Map();
  entries = [];
  emit();
};

/** A title as an address segment: lowercase, digits, `-`. */
export const slugify = (title: string): string =>
  title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'document';

const withTitle = (value: unknown, title: string): unknown => {
  if (typeof value === 'string') {
    return value.split('{title}').join(title);
  }
  if (Array.isArray(value)) {
    return value.map(item => withTitle(item, title));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, withTitle(item, title)]),
    );
  }
  return value;
};

/**
 * The editor state a new document starts from: `starterDocument.json` — the
 * file `datalayer docs new` reads too — with the title said.
 */
export const starterContent = (title: string): DocContent =>
  withTitle(starterDocument, title) as DocContent;

/** Whether a value is a Lexical editor state: an object with a `root`. */
export const isDocContent = (value: unknown): value is DocContent =>
  !!value &&
  typeof value === 'object' &&
  !!(value as { root?: unknown }).root &&
  typeof (value as { root?: unknown }).root === 'object';

/** The text of an editor state, one block a line — the Python half's `plain_text`. */
/** The element nodes that sit in a line of text rather than make a block. */
const INLINE_TYPES = new Set([
  'linebreak',
  'link',
  'autolink',
  'tab',
  'hashtag',
  'mention',
  'equation',
]);

export const plainText = (content: DocContent): string => {
  const lines: string[] = [];
  type Node = { text?: unknown; type?: unknown; children?: unknown };
  const childrenOf = (node: Node): Node[] =>
    Array.isArray(node.children)
      ? (node.children.filter(
          child => child && typeof child === 'object',
        ) as Node[])
      : [];
  const inline = (node: Node): string => {
    if (typeof node.text === 'string') {
      return node.text;
    }
    if (node.type === 'linebreak') {
      return '\n';
    }
    return childrenOf(node).map(inline).join('');
  };
  const isInline = (node: Node): boolean =>
    typeof node.text === 'string' || INLINE_TYPES.has(String(node.type));
  const block = (node: Node): void => {
    const children = childrenOf(node);
    // Blocks, unless one of them is inline: a block without children (a rule,
    // an embed, a cell's output) is still a block, and has no text.
    if (children.length > 0 && !children.some(isInline)) {
      children.forEach(block);
      return;
    }
    const text = inline(node);
    if (text.trim()) {
      lines.push(text);
    }
  };
  block(content.root as Node);
  return lines.join('\n');
};

/** What the backend answers for one document. */
type DocRecord = {
  id: string;
  collection: string;
  slug: string;
  title: string;
  content: DocContent;
};

const fromRecord = (record: DocRecord): DocEntry => ({
  collection: record.collection,
  slug: record.slug,
  title: record.title,
  content: record.content,
  source: 'backend',
});

const request = async <T>(
  path: string,
  init?: RequestInit,
): Promise<T | undefined> => {
  const { backendUrl } = state;
  if (!backendUrl) {
    return undefined;
  }
  const response = await fetch(`${backendUrl}${path}`, {
    ...init,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `The documents server said ${response.status}${detail ? `: ${detail}` : ''}`,
    );
  }
  return response.status === 204 ? undefined : ((await response.json()) as T);
};

/** Pull what the backend holds into the catalog; nothing when there is no backend. */
export const loadDocsFromBackend = async (): Promise<DocEntry[]> => {
  try {
    const records = await request<DocRecord[]>('/documents');
    if (!records) {
      return [];
    }
    const loaded = records.map(fromRecord);
    registerDocs(loaded, 'backend');
    set({ error: undefined });
    return loaded;
  } catch (error) {
    set({ error: (error as Error).message });
    return [];
  }
};

export type DocInput = {
  collection?: string;
  slug: string;
  title: string;
  content?: DocContent;
};

/** Add a document — to the catalog, and to the backend when there is one — and open it. */
export const addDoc = async (input: DocInput): Promise<DocEntry> => {
  const slug = input.slug.trim();
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(slug)) {
    throw new Error(
      `"${input.slug}" is not a slug: lowercase letters, digits, - _ . (64 at most).`,
    );
  }
  const entry: DocEntry = {
    collection: input.collection?.trim() ?? '',
    slug,
    title: input.title.trim() || slug,
    content: input.content ?? starterContent(input.title.trim() || slug),
    source: 'session',
  };
  const id = docId(entry);
  if (docById(id)) {
    throw new Error(`There is a document ${id} already.`);
  }
  if (!isDocContent(entry.content)) {
    throw new Error(
      '`content` must be a Lexical editor state: an object with a `root`.',
    );
  }
  await request('/documents', { method: 'POST', body: JSON.stringify(entry) });
  registerDocs([entry], 'session');
  openDoc(id);
  return entry;
};

/** The writes of each document, one after the other: the last asked is the last kept. */
const writes = new Map<string, Promise<unknown>>();

/**
 * Replace a document's title and content, by id, saving it to the backend.
 *
 * The open editor saves with the `revision` it started from. One asked before
 * the document was replaced would put the old content back: it is dropped.
 */
export const replaceDoc = (
  id: string,
  patch: { title?: string; content: DocContent },
  from?: { revision: number },
): Promise<DocEntry> => {
  const write = (writes.get(id) ?? Promise.resolve())
    .catch(() => undefined)
    .then(() => writeDoc(id, patch, from));
  writes.set(id, write);
  const done = () => {
    if (writes.get(id) === write) {
      writes.delete(id);
    }
  };
  write.then(done, done);
  return write;
};

const writeDoc = async (
  id: string,
  patch: { title?: string; content: DocContent },
  from?: { revision: number },
): Promise<DocEntry> => {
  const current = docById(id);
  if (!current) {
    throw new Error(`There is no document ${id}.`);
  }
  if (!isDocContent(patch.content)) {
    throw new Error(
      '`content` must be a Lexical editor state: an object with a `root`.',
    );
  }
  const revision = current.revision ?? 0;
  if (from && from.revision !== revision) {
    return current;
  }
  const { revision: _revision, ...kept } = current;
  const document: DocEntry = {
    ...kept,
    title: patch.title?.trim() || current.title,
    content: patch.content,
  };
  await request(`/documents/${id}`, {
    method: 'PUT',
    body: JSON.stringify(document),
  });
  const next = { ...document, revision: from ? revision : revision + 1 };
  catalog.set(id, next);
  refreshEntries();
  return next;
};

/** Remove a document, from the backend too; false when there was none. */
export const removeDoc = async (id: string): Promise<boolean> => {
  if (!docById(id)) {
    return false;
  }
  await request(`/documents/${id}`, { method: 'DELETE' });
  return unregisterDoc(id);
};

/** The "new document" dialog's submit: a slug from the title, then `addDoc`. */
export const createDoc = async (input: {
  title: string;
  collection?: string;
}): Promise<DocEntry> => {
  const entry = await addDoc({
    title: input.title,
    collection: input.collection,
    slug: slugify(input.title),
  });
  set({ creating: false });
  return entry;
};
