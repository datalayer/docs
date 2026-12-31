/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * An example opened as itself is read-only; a document exports as its YAML
 * spec (or one section of it) and imports one in three ways, each refusing
 * a file that does not fit it.
 */

import { parse } from 'yaml';
import {
  EXAMPLE_COLLECTION,
  addDoc,
  docById,
  getDocsState,
  isExampleDoc,
  listDocs,
  openExample,
  plainText,
  registerDocs,
  removeDoc,
  replaceDoc,
  resetDocsState,
  starterContent,
  type DocContent,
} from '../store';
import {
  documentFile,
  documentYaml,
  importDocSpec,
  importIntoDoc,
  parseDocSpec,
  sectionAt,
  sectionYaml,
  specFileName,
} from '../spec';
import {
  isDocsFileName,
  parseDocsFile,
  serializeDocsFile,
} from '../../embed/docsFile';

const text = (value: string) => ({
  type: 'text',
  text: value,
  detail: 0,
  format: 0,
  mode: 'normal',
  style: '',
  version: 1,
});
const heading = (tag: string, value: string) => ({
  type: 'heading',
  tag,
  children: [text(value)],
  direction: 'ltr',
  format: '',
  indent: 0,
  version: 1,
});
const paragraph = (value: string) => ({
  type: 'paragraph',
  children: [text(value)],
  direction: 'ltr',
  format: '',
  indent: 0,
  version: 1,
});
const doc = (...children: unknown[]): DocContent => ({
  root: {
    type: 'root',
    children,
    direction: 'ltr',
    format: '',
    indent: 0,
    version: 1,
  },
});

/** Title; intro; A (a1; A.1 (a11)); B (b1). */
const CONTENT = doc(
  heading('h1', 'Title'),
  paragraph('intro'),
  heading('h2', 'A'),
  paragraph('a1'),
  heading('h3', 'A.1'),
  paragraph('a11'),
  heading('h2', 'B'),
  paragraph('b1'),
);

const linesOf = (content: DocContent) => plainText(content).split('\n');

beforeEach(() => {
  resetDocsState();
  registerDocs([
    { collection: 'tests', slug: 'one', title: 'One', content: CONTENT },
  ]);
});

describe('an example opened as itself', () => {
  it('opens read-only under the example family, its title its name', () => {
    const entry = openExample('meeting-notes');
    expect(getDocsState().selected).toBe(`${EXAMPLE_COLLECTION}/meeting-notes`);
    expect(entry.source).toBe('example');
    expect(isExampleDoc(entry)).toBe(true);
    expect(linesOf(entry.content)[0]).toBe(entry.title);
    expect(listDocs().map(each => each.slug)).toContain('meeting-notes');
  });

  it('starts again from the example each time it is opened', () => {
    openExample('meeting-notes');
    const first = docById('example/meeting-notes')!.revision!;
    openExample('meeting-notes');
    expect(docById('example/meeting-notes')!.revision).toBe(first + 1);
  });

  it('refuses an unknown example', () => {
    expect(() => openExample('nope')).toThrow('There is no example "nope"');
  });

  it('refuses every write, saying to make a copy', async () => {
    openExample('meeting-notes');
    await expect(
      replaceDoc('example/meeting-notes', { content: CONTENT }),
    ).rejects.toThrow(
      'example/meeting-notes is an example, read-only: make a copy of it',
    );
    await expect(
      importIntoDoc(
        'example/meeting-notes',
        documentYaml('X', CONTENT),
        'replace',
      ),
    ).rejects.toThrow('is an example, read-only');
    expect(linesOf(docById('example/meeting-notes')!.content)[0]).toBe(
      'Meeting notes',
    );
  });

  it('keeps its family for the examples', async () => {
    await expect(
      addDoc({ collection: 'example', slug: 'mine', title: 'Mine' }),
    ).rejects.toThrow('The family "example" is kept for the examples');
  });

  it('leaves the list without a server when removed', async () => {
    const fetchSpy = jest.fn();
    (globalThis as { fetch?: unknown }).fetch = fetchSpy;
    openExample('project-brief');
    expect(await removeDoc('example/project-brief')).toBe(true);
    expect(docById('example/project-brief')).toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('sections', () => {
  it('run from the nearest heading to the next of its level or above', () => {
    expect(sectionAt(CONTENT, 5)).toMatchObject({
      title: 'A.1',
      start: 4,
      end: 6,
    });
    expect(sectionAt(CONTENT, 3)).toMatchObject({
      title: 'A',
      start: 2,
      end: 6,
    });
    expect(sectionAt(CONTENT, 6)).toMatchObject({
      title: 'B',
      start: 6,
      end: 8,
    });
    expect(sectionAt(CONTENT, 1)).toMatchObject({
      title: 'Title',
      start: 0,
      end: 8,
    });
  });

  it('are the block alone when no heading comes before it', () => {
    const content = doc(paragraph('first'), paragraph('second'));
    expect(sectionAt(content, 1)).toEqual({
      title: 'second',
      start: 1,
      end: 2,
      blocks: [paragraph('second')],
    });
  });

  it('refuse a block that is not there', () => {
    expect(() => sectionAt(CONTENT, 8)).toThrow(
      'There is no block 8 in this document: it has 8.',
    );
  });
});

describe('export', () => {
  it('writes the whole document as its YAML spec', () => {
    const yaml = documentYaml('One', CONTENT);
    expect(yaml.startsWith('kind: document\ntitle: One\ncontent:\n')).toBe(
      true,
    );
    expect(parse(yaml)).toEqual({
      kind: 'document',
      title: 'One',
      content: CONTENT,
    });
  });

  it('writes one section, its root keeping its own fields', () => {
    const spec = parse(sectionYaml(CONTENT, 3));
    expect(spec.kind).toBe('section');
    expect(spec.title).toBe('A');
    expect(linesOf(spec.content)).toEqual(['A', 'a1', 'A.1', 'a11']);
    expect(spec.content.root.direction).toBe('ltr');
    expect(spec.content.root.type).toBe('root');
  });

  it('exports a whole document as its .docs file, which imports as a document', () => {
    const text = documentFile('One', CONTENT);
    expect(JSON.parse(text)).toEqual({ title: 'One', content: CONTENT });
    expect(parseDocsFile(text)).toEqual({ title: 'One', content: CONTENT });
    expect(parseDocSpec(text)).toEqual({
      kind: 'document',
      title: 'One',
      content: CONTENT,
    });
    // The editor state alone, as an editor writes a .docs file on its own.
    const bare = serializeDocsFile({ content: CONTENT });
    expect(JSON.parse(bare)).toEqual(CONTENT);
    expect(parseDocsFile(bare)).toEqual({ content: CONTENT });
    expect(parseDocSpec(bare).kind).toBe('document');
    expect(() => parseDocsFile('kind: document')).toThrow('is not JSON');
    expect(() => parseDocsFile('{"title": "x"}')).toThrow('needs `content`');
    expect(isDocsFileName('notes.docs')).toBe(true);
    for (const old of [
      'notes.json',
      'notes.lexical',
      'notes.dlex',
      'notes.doc.yaml',
    ]) {
      expect(isDocsFileName(old)).toBe(false);
    }
  });

  it('names the files after the document', () => {
    expect(specFileName('tests/one')).toBe('tests-one.docs');
    expect(specFileName('one', 'A.1 Results!')).toBe(
      'one.a-1-results.section.yaml',
    );
  });
});

describe('import', () => {
  const current = { title: 'Mine', content: doc(paragraph('mine')) };

  it('replaces the whole document with a document export, YAML or JSON', () => {
    const replaced = importDocSpec(
      current,
      documentYaml('One', CONTENT),
      'replace',
    );
    expect(replaced).toEqual({ title: 'One', content: CONTENT });
    const fromJson = importDocSpec(
      current,
      JSON.stringify({ kind: 'document', content: CONTENT }),
      'replace',
    );
    expect(fromJson.title).toBe('Mine');
    expect(fromJson.content).toEqual(CONTENT);
  });

  it("adds a document export's blocks at the end", () => {
    const added = importDocSpec(
      current,
      documentYaml('One', CONTENT),
      'append',
    );
    expect(added.title).toBe('Mine');
    expect(linesOf(added.content)).toEqual([
      'mine',
      'Title',
      'intro',
      'A',
      'a1',
      'A.1',
      'a11',
      'B',
      'b1',
    ]);
  });

  it('adds a section export at the end', () => {
    const added = importDocSpec(current, sectionYaml(CONTENT, 7), 'section');
    expect(linesOf(added.content)).toEqual(['mine', 'B', 'b1']);
  });

  it('refuses a file that does not fit the way chosen', () => {
    expect(() =>
      importDocSpec(current, sectionYaml(CONTENT, 7), 'replace'),
    ).toThrow('This file is one section, not a whole document');
    expect(() =>
      importDocSpec(current, sectionYaml(CONTENT, 7), 'append'),
    ).toThrow('This file is one section, not a whole document');
    expect(() =>
      importDocSpec(current, documentYaml('One', CONTENT), 'section'),
    ).toThrow('This file is a whole document, not one section');
  });

  it('refuses what is not a document export, saying why', () => {
    expect(() => parseDocSpec('kind: [')).toThrow(
      'This file is not YAML or JSON',
    );
    expect(() => parseDocSpec('- a\n- b\n')).toThrow(
      'This file is not a document export: it should hold',
    );
    expect(() =>
      parseDocSpec(JSON.stringify({ kind: 'deck', content: CONTENT })),
    ).toThrow('its `kind` should be `document` or `section`');
    expect(() =>
      parseDocSpec(JSON.stringify({ kind: 'document', content: {} })),
    ).toThrow("The file's `content` is not a document");
    expect(() =>
      parseDocSpec(
        JSON.stringify({ kind: 'document', title: 3, content: CONTENT }),
      ),
    ).toThrow("The file's `title` should be text.");
    expect(() =>
      parseDocSpec(
        JSON.stringify({ kind: 'document', content: doc(paragraph('a'), 4) }),
      ),
    ).toThrow('Block 2 of the file is not a block');
    expect(() =>
      parseDocSpec(JSON.stringify({ kind: 'document', content: doc() })),
    ).toThrow('The file holds no blocks');
  });

  it('saves an import into a document, which its editor starts again from', async () => {
    registerDocs([
      {
        collection: 'tests',
        slug: 'two',
        title: 'Two',
        content: starterContent('Two'),
      },
    ]);
    const entry = await importIntoDoc(
      'tests/two',
      documentYaml('One', CONTENT),
      'replace',
    );
    expect(entry.title).toBe('One');
    expect(entry.revision).toBe(1);
    expect(docById('tests/two')!.content).toEqual(CONTENT);
    // From what the editor holds now, when it is ahead of the catalog.
    await importIntoDoc(
      'tests/two',
      sectionYaml(CONTENT, 7),
      'section',
      doc(paragraph('typed')),
    );
    expect(linesOf(docById('tests/two')!.content)).toEqual([
      'typed',
      'B',
      'b1',
    ]);
    await expect(
      importIntoDoc('tests/none', documentYaml('One', CONTENT), 'replace'),
    ).rejects.toThrow('There is no document tests/none.');
  });
});
