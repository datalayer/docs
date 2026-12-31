/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The editor an example opens in: not editable, the agent's block tools
 * refused on it, while the header still learns which section the reader is
 * in, to export it.
 */

import { buildEditorFromExtensions } from '@lexical/extension';
import { RichTextExtension } from '@lexical/rich-text';
import { $getRoot, $isElementNode, defineExtension } from 'lexical';
import { ReadOnlyExtension, createDocTracker } from '../DocsView';
import { LexicalAdapter } from '../../state/LexicalAdapter';
import type { DocContent } from '../store';

// The adapter's cell outputs and block reading are not what this is about.
jest.mock('../../plugins/JupyterInputOutputPlugin', () => ({
  $jupyterOutputNodeFor: jest.fn(),
}));
jest.mock('../../tools/utils/blocks', () => ({
  editorStateToBlocks: () => [],
  parseMarkdownFormatting: jest.fn(),
}));

const paragraph = (value: string) => ({
  type: 'paragraph',
  children: [
    {
      type: 'text',
      text: value,
      detail: 0,
      format: 0,
      mode: 'normal',
      style: '',
      version: 1,
    },
  ],
  direction: 'ltr',
  format: '',
  indent: 0,
  version: 1,
});
const STATE = JSON.stringify({
  root: {
    type: 'root',
    children: [paragraph('one'), paragraph('two'), paragraph('three')],
    direction: 'ltr',
    format: '',
    indent: 0,
    version: 1,
  },
});

const build = (readOnly: boolean) => {
  const tracker = createDocTracker();
  const editor = buildEditorFromExtensions(
    defineExtension({
      name: 'test',
      dependencies: [
        RichTextExtension,
        ...(readOnly ? [ReadOnlyExtension] : []),
        tracker.extension,
      ],
      $initialEditorState: STATE,
    }),
  );
  return { editor, tracker };
};

describe('the editor of an example', () => {
  it('is not editable; a document of the store is', () => {
    expect(build(true).editor.isEditable()).toBe(false);
    expect(build(false).editor.isEditable()).toBe(true);
  });

  it('refuses the block tools that write, and reads still', async () => {
    const { editor } = build(true);
    const adapter = new LexicalAdapter(editor);
    const refusal = {
      success: false,
      error:
        'This document is read-only (an example, or one open to view only): make a copy of it to change it.',
    };
    await expect(
      adapter.insertBlock(
        { block_id: '', block_type: 'paragraph', source: 'x' },
        'BOTTOM',
      ),
    ).resolves.toEqual(refusal);
    await expect(adapter.deleteBlock(['a'])).resolves.toEqual(refusal);
    await expect(
      adapter.updateBlock('a', {
        block_id: 'a',
        block_type: 'paragraph',
        source: 'x',
      }),
    ).resolves.toEqual(refusal);
    await expect(adapter.getBlockCount()).resolves.toBe(0);
    expect(
      editor.getEditorState().read(() => $getRoot().getTextContent()),
    ).toBe('one\n\ntwo\n\nthree');
  });
});

describe('the tracker', () => {
  it('knows the top-level block of the selection, and the latest state', () => {
    const { editor, tracker } = build(false);
    expect(tracker.block()).toBeUndefined();
    editor.update(
      () => {
        const second = $getRoot().getChildren()[1];
        if ($isElementNode(second)) {
          second.selectStart();
        }
      },
      { discrete: true },
    );
    expect(tracker.block()).toBe(1);
    const content = tracker.content() as DocContent;
    expect(content.root.children).toHaveLength(3);
  });

  it('replaces what the editor holds as one edit of its own, once it is drawn', () => {
    const { editor, tracker } = build(false);
    const next = {
      root: {
        type: 'root',
        children: [paragraph('alpha'), paragraph('beta')],
        direction: 'ltr',
        format: '',
        indent: 0,
        version: 1,
      },
    } as unknown as DocContent;
    // Not drawn (a room that has not sent its document yet): refused.
    expect(() => tracker.replace(next)).toThrow(/not on screen yet/);
    const page = document.createElement('div');
    page.contentEditable = 'true';
    document.body.appendChild(page);
    editor.setRootElement(page);
    const updates: number[] = [];
    const stop = editor.registerUpdateListener(({ dirtyElements }) => {
      updates.push(dirtyElements.size);
    });
    tracker.replace(next);
    // One update with dirty nodes: what a room's binding hears as typing.
    expect(updates.filter(size => size > 0)).toHaveLength(1);
    expect(
      editor.getEditorState().read(() => $getRoot().getTextContent()),
    ).toBe('alpha\n\nbeta');
    // A block the editor does not know leaves the document as it was.
    expect(() =>
      tracker.replace({
        root: {
          ...next.root,
          children: [{ type: 'no-such-block', version: 1 }],
        },
      } as unknown as DocContent),
    ).toThrow();
    expect(
      editor.getEditorState().read(() => $getRoot().getTextContent()),
    ).toBe('alpha\n\nbeta');
    // View only: refused.
    editor.setEditable(false);
    expect(() => tracker.replace(next)).toThrow(/view only/);
    stop();
    editor.setRootElement(null);
    page.remove();
  });
});
