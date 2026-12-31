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
 * `datalayer docs server`, or of any Reactor host with `datalayer_docs`).
 * A document of the reader's spaces, opened here (`openSpaceDoc`), joins the
 * catalog too: edited in its room on the space's service when the plugin was
 * given the spaces' rooms (`configureDocsSpaces`), its changes written back
 * to its space otherwise.
 *
 * A new document starts from the starter (`starterContent`) or as a copy of
 * one of the examples (`DOC_EXAMPLES`). An example opened as itself
 * (`openExample`) joins the catalog read-only, under the `example` family:
 * every write to it is refused, a copy of it is what is edited.
 *
 * With a collaboration (`configureDocsCollaboration`), a document of the
 * backend is a room: its editor is bound to the room, which keeps it; the
 * catalog's copy follows the editor (`mirrorDoc`) and saves nothing. So is a
 * document of a space in its room: the room is what the document is, nothing
 * is written to the space from here, and a command that replaces it whole
 * does so through its editor, as somebody typing would.
 *
 * @module plugin/store
 */

import { useSyncExternalStore } from 'react';
import type { OpenArtifactRequest } from '@datalayer/reactor';
import type { DocsCollaboration } from '../collaboration/localServer';
import type { DocRoomDoor } from '../collaboration/room';
import type { SpaceDocsCollaboration } from '../collaboration/spaceRooms';
import { getOpenDocEditor } from './openEditor';
import starterDocument from './starterDocument.json';
import exampleDocuments from './exampleDocuments.json';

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
  /**
   * Where it came from: the host, a contribution, the backend, this session,
   * one of the reader's spaces (`space` says which), or one of the examples,
   * opened read-only (its slug is the example's id).
   */
  source?:
    'host' | 'contribution' | 'backend' | 'session' | 'space' | 'example';
  /** The space a `space` document came from, and whether a change is saved back to it. */
  space?: SpaceOrigin;
  /**
   * How many times its content was replaced by something other than its editor
   * (a command, an agent): the editor starts again from each one.
   */
  revision?: number;
};

/** Where a document opened from a space came from. */
export type SpaceOrigin = {
  /** The space's id. */
  id: string;
  /** The space's name, for the list. */
  name: string;
  /** The document's id in the space. */
  artifact: string;
  /**
   * Whether a change is written back to the space; else the document here is
   * a copy, or (`room`) kept by its room.
   */
  saves: boolean;
  /** The document is edited in its room on the space's service, which keeps it. */
  room?: boolean;
  /**
   * In a room: whether the catalog's copy is the document (read from the
   * space when it opened, or sent by the room since). Until then the copy
   * is empty, and is not read as the document.
   */
  arrived?: boolean;
};

export type DocsState = {
  /** The id of the open document, or none — the list is shown instead. */
  selected?: string;
  /** Whether the "new document" dialog is on screen. */
  creating: boolean;
  /** The example the dialog starts from, when it was opened for one; else the starter. */
  creatingFrom?: string;
  /** Where documents are saved and loaded, when the plugin was given one. */
  backendUrl?: string;
  /** Whether the documents' cells run on a kernel in the browser (Pyodide). */
  browserKernel: boolean;
  /** What makes the backend's documents rooms, edited with others; none: each is edited alone. */
  collaboration?: DocsCollaboration;
  /** What makes the documents of a space rooms; none: each is a copy, saved back when it can be. */
  spaces?: SpaceDocsCollaboration;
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
/**
 * Show the "new document" dialog, starting from an example when one is named
 * (its id, as `DOC_EXAMPLES` lists it). An unknown example is refused.
 */
export const beginNewDoc = (example?: string): void => {
  if (example !== undefined) {
    docExample(example);
  }
  set({ creating: true, creatingFrom: example });
};
export const cancelNewDoc = (): void =>
  set({ creating: false, creatingFrom: undefined });
export const configureDocsKernel = (browserKernel: boolean): void =>
  set({ browserKernel });
export const configureDocsCollaboration = (
  collaboration: DocsCollaboration | undefined,
): void => set({ collaboration });

export const configureDocsSpaces = (
  spaces: SpaceDocsCollaboration | undefined,
): void => set({ spaces });

/**
 * Whether a document is a room of the backend: one the backend keeps, when
 * the plugin was given a collaboration.
 */
export const isBackendRoomDoc = (entry: Pick<DocEntry, 'source'>): boolean =>
  !!state.collaboration &&
  !!state.backendUrl &&
  (entry.source === 'backend' || entry.source === 'session');

/** Whether a document is one of a space, edited in its room on the space's service. */
export const isSpaceRoomDoc = (
  entry: Pick<DocEntry, 'source' | 'space'>,
): boolean => entry.source === 'space' && entry.space?.room === true;

/**
 * Whether a document is a room: one the backend keeps, when the plugin was
 * given a collaboration, or one of a space in its room. An example, a
 * host's or a contribution's is edited alone; so is a document of a space
 * the plugin was given no rooms for.
 */
export const isRoomDoc = (entry: Pick<DocEntry, 'source' | 'space'>): boolean =>
  isBackendRoomDoc(entry) || isSpaceRoomDoc(entry);

/**
 * Keep the catalog's copy of a room's document in step with its editor:
 * nothing is saved, the room's server keeps the document. What reads the
 * catalog (the list, an export, a rename) reads what is on screen.
 */
export const mirrorDoc = (id: string, content: DocContent): void => {
  const current = docById(id);
  if (!current || !isDocContent(content)) {
    return;
  }
  catalog.set(id, {
    ...current,
    content,
    // What the room sent is the document, whatever was read before it.
    ...(current.space?.room
      ? { space: { ...current.space, arrived: true } }
      : {}),
  });
  refreshEntries();
};

/**
 * What a document holds, for a command that reads it. A document of a space
 * whose room has not sent it yet, and that could not be read from the space
 * either, is not read as the empty copy the catalog holds meanwhile.
 */
export const readableContent = (entry: DocEntry): DocContent => {
  if (isSpaceRoomDoc(entry) && !entry.space?.arrived) {
    throw new Error(
      `${docId(entry)} is still arriving from its room: read it again in a moment.`,
    );
  }
  return entry.content;
};

/** The documents whose room is view only, by id: read here, not written. */
let viewOnly: ReadonlySet<string> = new Set();

/** Say whether a document's room is view only, as its door answered. */
export const setDocViewOnly = (id: string, view: boolean): void => {
  if (viewOnly.has(id) === view) {
    return;
  }
  const next = new Set(viewOnly);
  if (view) {
    next.add(id);
  } else {
    next.delete(id);
  }
  viewOnly = next;
  emit();
};

/** Whether a document is open to view only. */
export const isViewOnlyDoc = (id: string): boolean => viewOnly.has(id);

/** Refuse a write to a document open to view only. */
export const refuseViewOnly = (id: string): void => {
  if (viewOnly.has(id)) {
    throw new Error(
      `${id} is open to view only: what opened it does not let it be changed.`,
    );
  }
};

export const configureDocsBackend = (backendUrl: string | undefined): void =>
  set({ backendUrl: backendUrl ? backendUrl.replace(/\/+$/, '') : undefined });

/** For tests, and a host that rebuilds its reactor. */
export const resetDocsState = (): void => {
  state = INITIAL;
  viewOnly = new Set();
  spaceWriters.clear();
  spaceDoors.clear();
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

/** A document a new one can start from, as a copy: what it is and its content. */
export type DocExample = {
  /** What `example` is given as, to the dialog, the command and the agent tool. */
  id: string;
  name: string;
  /** One line on what it holds. */
  description: string;
  /** Its editor state; its title heading says `{title}`, the title typed. */
  content: DocContent;
};

/**
 * The example documents: `exampleDocuments.json`, the file the Python half
 * reads too (`datalayer_docs/example_documents.json`, kept equal by a test).
 */
export const DOC_EXAMPLES: readonly DocExample[] =
  exampleDocuments as unknown as DocExample[];

/** An example by id; an unknown one is refused, naming those there are. */
export const docExample = (id: string): DocExample => {
  const example = DOC_EXAMPLES.find(candidate => candidate.id === id);
  if (!example) {
    throw new Error(
      `There is no example "${id}". The examples: ${DOC_EXAMPLES.map(candidate => candidate.id).join(', ')}.`,
    );
  }
  return example;
};

/** A copy of an example's content, its title heading saying the title given. */
export const exampleContent = (id: string, title: string): DocContent =>
  withTitle(docExample(id).content, title) as DocContent;

/** The family an example opened as itself is filed under: `example/<example id>`. */
export const EXAMPLE_COLLECTION = 'example';

/** Whether a document is one of the examples, opened read-only. */
export const isExampleDoc = (entry: Pick<DocEntry, 'source'>): boolean =>
  entry.source === 'example';

/** Refuse a write to an example, saying how to change one. */
export const refuseExample = (entry: DocEntry): void => {
  if (isExampleDoc(entry)) {
    throw new Error(
      `${docId(entry)} is an example, read-only: make a copy of it (New document from the example "${entry.slug}") to change it.`,
    );
  }
};

/**
 * Open an example as itself, read-only: it joins the catalog under the
 * `example` family, its title heading saying its name. Opened again, it
 * starts from the example as it is. An unknown example is refused.
 */
export const openExample = (id: string): DocEntry => {
  const example = docExample(id);
  const entry: DocEntry = {
    collection: EXAMPLE_COLLECTION,
    slug: example.id,
    title: example.name,
    content: exampleContent(example.id, example.name),
    source: 'example',
  };
  const key = docId(entry);
  catalog.set(key, { ...entry, revision: (docById(key)?.revision ?? 0) + 1 });
  refreshEntries();
  set({ selected: key });
  return entry;
};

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
  /** Its editor state; else the example's, else the starter's. */
  content?: DocContent;
  /** The example it starts as a copy of, by id; not with `content`. */
  example?: string;
};

/** Add a document — to the catalog, and to the backend when there is one — and open it. */
export const addDoc = async (input: DocInput): Promise<DocEntry> => {
  const slug = input.slug.trim();
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(slug)) {
    throw new Error(
      `"${input.slug}" is not a slug: lowercase letters, digits, - _ . (64 at most).`,
    );
  }
  if (input.collection?.trim() === EXAMPLE_COLLECTION) {
    throw new Error(
      `The family "${EXAMPLE_COLLECTION}" is kept for the examples: choose another.`,
    );
  }
  if (input.content !== undefined && input.example !== undefined) {
    throw new Error('Pass `content` or `example`, not both.');
  }
  const title = input.title.trim() || slug;
  const entry: DocEntry = {
    collection: input.collection?.trim() ?? '',
    slug,
    title,
    content:
      input.content ??
      (input.example !== undefined
        ? exampleContent(input.example, title)
        : starterContent(title)),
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
  refuseExample(current);
  refuseViewOnly(id);
  if (!isDocContent(patch.content)) {
    throw new Error(
      '`content` must be a Lexical editor state: an object with a `root`.',
    );
  }
  const revision = current.revision ?? 0;
  if (from && from.revision !== revision) {
    return current;
  }
  if (isSpaceRoomDoc(current)) {
    return writeRoomDoc(id, current, patch.content);
  }
  const { revision: _revision, ...kept } = current;
  const document: DocEntry = {
    ...kept,
    title: patch.title?.trim() || current.title,
    content: patch.content,
  };
  if (current.source === 'space') {
    // The editor settles what it was given (a code block highlighted, a
    // node normalized) and hands it back unchanged in content: that is no
    // change for the space to be told about.
    if (
      document.title === current.title &&
      JSON.stringify(document.content) === JSON.stringify(current.content)
    ) {
      return current;
    }
    // Its space keeps it; a copy is kept here only.
    await spaceWriters.get(id)?.(document.content);
  } else {
    await request(`/documents/${id}`, {
      method: 'PUT',
      body: JSON.stringify(document),
    });
  }
  const next = { ...document, revision: from ? revision : revision + 1 };
  catalog.set(id, next);
  refreshEntries();
  return next;
};

/**
 * Replace a document of a space that is in its room: through its editor on
 * screen, which the room hears as it hears somebody typing. Nothing is
 * written to the space behind the room's back, where a whole file would be
 * overwritten by the room's next save, or overwrite the room. Its title is
 * the space's: not changed from here.
 */
const writeRoomDoc = (
  id: string,
  current: DocEntry,
  content: DocContent,
): DocEntry => {
  const editor = getOpenDocEditor(id);
  if (!editor?.replace) {
    throw new Error(
      `${id} is edited in its room: open it here to change it, it is replaced through its editor.`,
    );
  }
  editor.replace(content);
  const next: DocEntry = {
    ...current,
    content,
    space: current.space && { ...current.space, arrived: true },
  };
  catalog.set(id, next);
  refreshEntries();
  return next;
};

/**
 * Remove a document, from the backend too; false when there was none. A
 * document of a space leaves this list only: the space keeps it; so does an
 * example.
 */
export const removeDoc = async (id: string): Promise<boolean> => {
  const current = docById(id);
  if (!current) {
    return false;
  }
  refuseViewOnly(id);
  if (current.source === 'space') {
    spaceWriters.delete(id);
    spaceDoors.delete(id);
  } else if (!isExampleDoc(current)) {
    await request(`/documents/${id}`, { method: 'DELETE' });
  }
  return unregisterDoc(id);
};

/** The collection a document of a space is filed under: `space/<artifact id>`. */
export const SPACE_COLLECTION = 'space';

/** How each document of a space is written back, by id; none for a copy. */
const spaceWriters = new Map<string, (content: DocContent) => Promise<void>>();

/**
 * What the door of each room document of a space answered when it opened,
 * by id: handed once to the first connection of its editor, so opening asks
 * the door once.
 */
const spaceDoors = new Map<string, DocRoomDoor>();

/**
 * The door's answer kept from when a document of a space opened, taken:
 * the next connection asks the door itself.
 */
export const takeSpaceDocDoor = (id: string): DocRoomDoor | undefined => {
  const door = spaceDoors.get(id);
  spaceDoors.delete(id);
  return door;
};

/** A document with nothing in it: what the catalog holds of a room that has not sent its own yet. */
const emptyContent = (): DocContent => ({
  root: {
    type: 'root',
    children: [],
    direction: null,
    format: '',
    indent: 0,
    version: 1,
  },
});

/**
 * Open a document of the reader's spaces, as the reactor's `ArtifactOpeners`
 * hands it: add it to the catalog (source `space`), open it.
 *
 * With the rooms of its source (`configureDocsSpaces`), it is edited in its
 * room: the door is asked here, once, beside the read of the document, and
 * a door that refuses (not shared, signed out, gone) rejects with what it
 * said: nothing is opened as a copy instead. The room is what the document
 * is from then on: nothing is written to the space from here. The read is
 * the catalog's copy until the room sends its own; somebody who may view
 * the room but not read the document through the space starts with none.
 *
 * Without rooms, its editor state is read, and every later save writes it
 * back through the request's `write`; a request without one opens a copy,
 * and the list says so. Rejects with a sentence when the content is not a
 * Lexical editor state.
 */
export const openSpaceDoc = async (
  request: OpenArtifactRequest,
): Promise<DocEntry> => {
  const base = {
    collection: SPACE_COLLECTION,
    slug: slugify(request.id),
    title: request.name?.trim() || 'Untitled document',
    source: 'space' as const,
  };
  const origin = {
    id: request.location?.id ?? '',
    name: request.location?.name ?? request.location?.handle ?? 'Your space',
    artifact: request.id,
  };
  const id = docId(base);
  const { spaces } = state;
  let entry: DocEntry;
  if (spaces && spaces.source === request.source) {
    // The door decides; the read only fills the catalog until the room does.
    const [door, read] = await Promise.all([
      spaces.door(request.id),
      request.content.read().then(
        content => (isDocContent(content) ? content : undefined),
        () => undefined,
      ),
    ]);
    entry = {
      ...base,
      content: read ?? emptyContent(),
      space: { ...origin, saves: false, room: true, arrived: Boolean(read) },
    };
    spaceWriters.delete(id);
    spaceDoors.set(id, door);
    setDocViewOnly(id, door.access === 'view');
  } else {
    const content = await request.content.read();
    if (!isDocContent(content)) {
      throw new Error(
        'This document is not a Lexical editor state, so it does not open here.',
      );
    }
    const write = request.content.write;
    entry = {
      ...base,
      content,
      space: { ...origin, saves: Boolean(write) },
    };
    if (write) {
      spaceWriters.set(id, next => write(next));
    } else {
      spaceWriters.delete(id);
    }
    spaceDoors.delete(id);
  }
  // Opened again, it starts from what the space holds now.
  const revision = (docById(id)?.revision ?? 0) + 1;
  catalog.set(id, { ...entry, revision });
  refreshEntries();
  set({ selected: id, error: undefined });
  return entry;
};

/**
 * The "new document" dialog's submit: a slug from the title, then `addDoc`,
 * from the starter or, when one is named, a copy of an example.
 */
export const createDoc = async (input: {
  title: string;
  collection?: string;
  example?: string;
}): Promise<DocEntry> => {
  const entry = await addDoc({
    title: input.title,
    collection: input.collection,
    slug: slugify(input.title),
    example: input.example,
  });
  set({ creating: false, creatingFrom: undefined });
  return entry;
};
