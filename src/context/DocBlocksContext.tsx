/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The blocks a host adds to the editor's insert menus: the `/` menu and the
 * toolbar's *Insert*. A block is a record, not a Lexical plug-in: its title,
 * what finds it, the Lexical extensions it needs (its node, its command) and
 * what inserting it does.
 *
 * The editor takes them as its `blocks` prop and hands them down through
 * this context; it knows nothing of where they come from. In a Reactor host
 * they are the contributions to the `datalayer.docs.block` point (see
 * `plugin/points`), which the docs view reads and passes on.
 *
 * @module context/DocBlocksContext
 */

import { createContext, useContext } from 'react';
import type { Icon } from '@primer/octicons-react';
import type { AnyLexicalExtensionArgument, LexicalEditor } from 'lexical';

/** A block the insert menus offer beside the editor's own. */
export type DocBlock = {
  /** Its identity among the blocks: `acme.callout`. Two blocks of one id are refused. */
  id: string;
  /** What the menus read: `Callout`. */
  title: string;
  /** More words the `/` menu finds it by. */
  keywords?: string[];
  /** An octicon, beside its title. */
  icon?: Icon;
  /**
   * The Lexical extensions the block needs in the editor: the one that
   * registers its node, its command. The editor is built with them.
   */
  extensions?: AnyLexicalExtensionArgument[];
  /** Insert the block at the selection: dispatch its command, or update the editor. */
  insert: (editor: LexicalEditor) => void;
};

const NO_BLOCKS: readonly DocBlock[] = [];

export const DocBlocksContext = createContext<readonly DocBlock[]>(NO_BLOCKS);

/** The blocks the host added to this editor; none outside one. */
export const useDocBlocks = (): readonly DocBlock[] =>
  useContext(DocBlocksContext);

/** Refuse a list where two blocks share an id, or one has no id, title or `insert`. */
export const checkDocBlocks = (blocks: readonly DocBlock[]): void => {
  const seen = new Set<string>();
  for (const block of blocks) {
    if (typeof block.id !== 'string' || !block.id.trim()) {
      throw new Error('A block needs an `id`.');
    }
    if (typeof block.title !== 'string' || !block.title.trim()) {
      throw new Error(`The block ${block.id} needs a \`title\`.`);
    }
    if (typeof block.insert !== 'function') {
      throw new Error(`The block ${block.id} needs an \`insert\` function.`);
    }
    if (seen.has(block.id)) {
      throw new Error(`The block ${block.id} is registered twice.`);
    }
    seen.add(block.id);
  }
};

/** The Lexical extensions the blocks need, each once, in the blocks' order. */
export const docBlockExtensions = (
  blocks: readonly DocBlock[],
): AnyLexicalExtensionArgument[] => {
  const extensions: AnyLexicalExtensionArgument[] = [];
  for (const block of blocks) {
    for (const extension of block.extensions ?? []) {
      if (!extensions.includes(extension)) {
        extensions.push(extension);
      }
    }
  }
  return extensions;
};

/** Whether the `/` menu's query finds a block: in its title or one of its keywords. */
export const docBlockMatches = (block: DocBlock, query: string): boolean => {
  const needle = query.trim().toLowerCase();
  return (
    !needle ||
    block.title.toLowerCase().includes(needle) ||
    (block.keywords ?? []).some(keyword =>
      keyword.toLowerCase().includes(needle),
    )
  );
};
