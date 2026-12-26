/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The example documents a new one can start from: each is an editor state
 * the editor opens — every node of it a type the editor registers — with a
 * title heading that becomes the title typed.
 */

import { createHeadlessEditor } from '@lexical/headless';
import { CodeHighlightNode, CodeNode } from '@lexical/code';
import { AutoLinkNode, LinkNode } from '@lexical/link';
import { ListItemNode, ListNode } from '@lexical/list';
import { HorizontalRuleNode } from '@lexical/react/LexicalHorizontalRuleNode';
import { HeadingNode, QuoteNode } from '@lexical/rich-text';
import { TableCellNode, TableNode, TableRowNode } from '@lexical/table';
import { $getRoot } from 'lexical';
import { EquationNode } from '../../nodes/EquationNode';
import {
  DOC_EXAMPLES,
  docExample,
  exampleContent,
  plainText,
  type DocContent,
} from '../store';

/** The nodes of the editor's extensions that the examples may hold. */
const NODES = [
  HeadingNode,
  QuoteNode,
  ListNode,
  ListItemNode,
  CodeNode,
  CodeHighlightNode,
  LinkNode,
  AutoLinkNode,
  TableNode,
  TableRowNode,
  TableCellNode,
  HorizontalRuleNode,
  EquationNode,
];

/** The text of an editor state once the editor has read it. */
const parsedText = (content: DocContent): string => {
  const editor = createHeadlessEditor({
    nodes: NODES,
    onError: error => {
      throw error;
    },
  });
  const state = editor.parseEditorState(JSON.stringify(content));
  return state.read(() => $getRoot().getTextContent());
};

describe('the example documents', () => {
  it('are a few, each with an id, a name and a one-line description', () => {
    expect(DOC_EXAMPLES.length).toBeGreaterThanOrEqual(3);
    const ids = DOC_EXAMPLES.map(example => example.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const example of DOC_EXAMPLES) {
      expect(example.id).toMatch(/^[a-z0-9-]+$/);
      expect(example.name.trim()).not.toBe('');
      expect(example.description.trim()).not.toBe('');
      expect(example.description).not.toContain('\n');
    }
  });

  it.each(DOC_EXAMPLES.map(example => [example.id]))(
    '%s opens in the editor, with no node of an unknown type',
    id => {
      const text = parsedText(exampleContent(id, 'Weekly sync'));
      expect(text.startsWith('Weekly sync')).toBe(true);
    },
  );

  it('fails on a node the editor does not register', () => {
    const content = exampleContent(DOC_EXAMPLES[0].id, 'Any');
    const children = content.root.children ?? [];
    const broken: DocContent = {
      ...content,
      root: {
        ...content.root,
        children: [...children, { type: 'no-such-node', version: 1 }],
      },
    };
    expect(() => parsedText(broken)).toThrow('no-such-node');
  });

  it('take the title typed in their title heading, and leave the example as it was', () => {
    for (const example of DOC_EXAMPLES) {
      const before = JSON.stringify(example.content);
      expect(before).toContain('{title}');
      const copy = exampleContent(example.id, 'Quarterly plan');
      expect(plainText(copy).split('\n')[0]).toBe('Quarterly plan');
      expect(JSON.stringify(copy)).not.toContain('{title}');
      expect(JSON.stringify(example.content)).toBe(before);
    }
  });

  it('refuses an unknown example, naming those there are', () => {
    expect(() => docExample('nope')).toThrow(
      `There is no example "nope". The examples: ${DOC_EXAMPLES.map(e => e.id).join(', ')}.`,
    );
  });
});
