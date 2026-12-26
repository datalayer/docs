/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * `datalayer.docs.block`: a plugin registers a block of its own for the
 * editor's insert menus. The block is a record; the editor is built with the
 * Lexical extension it names, and inserting it puts its node in the document.
 */

import {
  buildReactorFromPlugins,
  contribution,
  definePlugin,
} from '@datalayer/reactor';
import { buildEditorFromExtensions } from '@lexical/extension';
import { RichTextExtension } from '@lexical/rich-text';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $insertNodes,
  COMMAND_PRIORITY_EDITOR,
  createCommand,
  defineExtension,
} from 'lexical';
import {
  DocBlocks,
  checkDocBlocks,
  docBlockExtensions,
  docBlockMatches,
  docsShellPlugins,
  type DocBlock,
} from '..';

const INSERT_CALLOUT_COMMAND = createCommand<string>('INSERT_CALLOUT');

/** What the block needs in the editor: its command. */
const CalloutExtension = defineExtension({
  name: '@acme/callout',
  register: editor =>
    editor.registerCommand(
      INSERT_CALLOUT_COMMAND,
      text => {
        const paragraph = $createParagraphNode();
        paragraph.append($createTextNode(`Note: ${text}`));
        $insertNodes([paragraph]);
        return true;
      },
      COMMAND_PRIORITY_EDITOR,
    ),
});

const CALLOUT: DocBlock = {
  id: 'acme.callout',
  title: 'Callout',
  keywords: ['note', 'aside'],
  extensions: [CalloutExtension],
  insert: editor => {
    editor.dispatchCommand(INSERT_CALLOUT_COMMAND, 'read this');
  },
};

const STAMP: DocBlock = {
  id: 'acme.stamp',
  title: 'Stamp',
  // The same extension as the callout: the editor takes it once.
  extensions: [CalloutExtension],
  insert: editor => {
    editor.dispatchCommand(INSERT_CALLOUT_COMMAND, 'stamped');
  },
};

const CalloutPlugin = definePlugin({
  name: '@acme/callout',
  contributes: [
    contribution(DocBlocks, CALLOUT, { id: 'callout', order: 10 }),
    contribution(DocBlocks, STAMP, { id: 'stamp', order: 20 }),
  ],
});

describe('datalayer.docs.block', () => {
  it("lists a plugin's blocks while the plugin is on", async () => {
    const reactor = buildReactorFromPlugins([
      ...docsShellPlugins(),
      CalloutPlugin,
    ]);
    reactor.start();
    await reactor.whenReady();
    const blocks = () =>
      reactor.getContributions(DocBlocks).map(each => each.value);
    expect(blocks()).toEqual([CALLOUT, STAMP]);
    expect(() => checkDocBlocks(blocks())).not.toThrow();
    reactor.disable('@acme/callout');
    expect(blocks()).toEqual([]);
  });

  it('builds the editor with what the blocks need, and inserts a block', async () => {
    const extensions = docBlockExtensions([CALLOUT, STAMP]);
    expect(extensions).toEqual([CalloutExtension]);
    const editor = buildEditorFromExtensions(
      defineExtension({
        name: 'test',
        dependencies: [RichTextExtension, ...extensions],
      }),
    );
    editor.update(() => $getRoot().selectEnd(), { discrete: true });
    CALLOUT.insert(editor);
    STAMP.insert(editor);
    // A dispatched command is applied with the editor's next update.
    await Promise.resolve();
    editor.update(() => undefined, { discrete: true });
    const text = editor
      .getEditorState()
      .read(() => $getRoot().getTextContent());
    expect(text).toContain('Note: read this');
    expect(text).toContain('Note: stamped');
  });

  it('is found in the / menu by its title or a keyword', () => {
    expect(docBlockMatches(CALLOUT, '')).toBe(true);
    expect(docBlockMatches(CALLOUT, 'call')).toBe(true);
    expect(docBlockMatches(CALLOUT, 'ASIDE')).toBe(true);
    expect(docBlockMatches(CALLOUT, 'table')).toBe(false);
    expect(docBlockMatches(STAMP, 'note')).toBe(false);
  });

  it('refuses a list that cannot be offered', () => {
    expect(() =>
      checkDocBlocks([CALLOUT, { ...STAMP, id: CALLOUT.id }]),
    ).toThrow('The block acme.callout is registered twice.');
    expect(() => checkDocBlocks([{ ...CALLOUT, id: ' ' }])).toThrow(
      'A block needs an `id`.',
    );
    expect(() => checkDocBlocks([{ ...CALLOUT, title: '' }])).toThrow(
      'The block acme.callout needs a `title`.',
    );
    expect(() =>
      checkDocBlocks([{ ...CALLOUT, insert: undefined as never }]),
    ).toThrow('The block acme.callout needs an `insert` function.');
  });
});
