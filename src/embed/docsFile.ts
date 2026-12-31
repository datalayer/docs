/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A document as a file: `<name>.docs`, JSON. It holds the document as the
 * store of `datalayer docs` keeps it, `{"title": …, "content": …}`, the
 * content being the Lexical editor state; a `.docs` file that holds the
 * editor state alone (`{"root": …}`) reads as a document too. It is what
 * *Export* downloads and what an editor in a desktop or an IDE opens.
 *
 * @module embed/docsFile
 */

import type { DocContent } from '../plugin/store';

/** The extension of a document file. */
export const DOCS_FILE_EXTENSION = '.docs';

/** The media type of a document file's content. */
export const DOCS_FILE_MEDIA_TYPE = 'application/json';

/** What a document file holds: the editor state, and the title when the file says it. */
export type DocsFile = { title?: string; content: DocContent };

/** Whether a file is a document, by its name. */
export const isDocsFileName = (name: string): boolean =>
  name.toLowerCase().endsWith(DOCS_FILE_EXTENSION);

const isState = (value: unknown): value is DocContent =>
  !!value &&
  typeof value === 'object' &&
  !!(value as { root?: unknown }).root &&
  typeof (value as { root?: unknown }).root === 'object';

/**
 * The document a `.docs` file holds: a stored document (`title` and
 * `content`) or an editor state alone. A text that is not JSON, or holds
 * neither, is refused with a sentence saying why.
 */
export const parseDocsFile = (text: string): DocsFile => {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `This is not a document file: its text is not JSON (${(error as Error).message}).`,
    );
  }
  if (isState(value)) {
    return { content: value };
  }
  const { title, content } = (value ?? {}) as Record<string, unknown>;
  if (!isState(content)) {
    throw new Error(
      'This is not a document file: it needs `content`, a Lexical editor state with a `root`.',
    );
  }
  if (title !== undefined && typeof title !== 'string') {
    throw new Error('This is not a document file: its `title` should be text.');
  }
  return title === undefined ? { content } : { title, content };
};

/** A document as the text of its `.docs` file, as `datalayer docs` writes it. */
export const serializeDocsFile = (file: DocsFile): string =>
  `${JSON.stringify(
    file.title === undefined
      ? file.content
      : { title: file.title, content: file.content },
    null,
    2,
  )}\n`;
