/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The block menu `/` opens.
 *
 * While it is open its keys are its own — a block's arrow handler
 * registered earlier, at the priority every block uses, never moves the
 * caret instead — the highlight passes over a disabled option, and what was
 * typed after `/` is hidden in the document and shown in the menu: Escape
 * shows it again where it was, a pick removes it.
 */

import { afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { act, useEffect, useMemo, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { useBasicTypeaheadTriggerMatch } from '@lexical/react/LexicalTypeaheadMenuPlugin';
import { HeadingNode, $createHeadingNode } from '@lexical/rich-text';
import { $setBlocksType } from '@lexical/selection';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_LOW,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
  type LexicalEditor,
  type TextNode,
} from 'lexical';
import { ThemeProvider } from '@primer/react';

import {
  BlockPickerMenu,
  BlockPickerOption,
  enabledIndex,
  HIDDEN_QUERY_HIGHLIGHT,
  stepBetween,
} from '../BlockPickerMenu';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** jsdom has no CSS highlights: a registry the test can read. */
class FakeHighlight {
  ranges: Range[];
  constructor(...ranges: Range[]) {
    this.ranges = ranges;
  }
}
const highlights = new Map<string, FakeHighlight>();

// JupyterLab's jest shim (jest.setup.js) puts a stand-in for every Range
// the document creates, one that cannot hold a place in the text: the menu
// needs real ones. jsdom's own are the document prototype's.
delete (document as unknown as { createRange?: unknown }).createRange;
// jsdom draws nothing: the editor and the menu's anchor ask where things are.
const RealRange = Object.getPrototypeOf(document.createRange()) as Record<
  string,
  unknown
>;
for (const [name, value] of [
  [
    'getBoundingClientRect',
    () =>
      ({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: 0,
        height: 0,
      }) as DOMRect,
  ],
  ['getClientRects', () => []],
] as const) {
  // Nor does it scroll: the menu scrolls its highlighted option into view.
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: () => undefined,
  });
  Object.defineProperty(RealRange, name, {
    configurable: true,
    writable: true,
    value,
  });
}

beforeAll(() => {
  (globalThis as unknown as { Highlight: unknown }).Highlight = FakeHighlight;
  (globalThis as unknown as { CSS: unknown }).CSS = { highlights };
});

class Option extends BlockPickerOption {
  onSelect: () => void;
  constructor(title: string, onSelect: () => void, disabled = false) {
    super(title, { disabled });
    this.onSelect = onSelect;
  }
}

/** What a block in the document does with an arrow: takes it, first. */
function GreedyArrows({ taken }: { taken: string[] }) {
  const [editor] = useLexicalComposerContext();
  useEffect(
    () =>
      editor.registerCommand(
        KEY_ARROW_DOWN_COMMAND,
        () => {
          taken.push('down');
          return true;
        },
        COMMAND_PRIORITY_LOW,
      ),
    [editor, taken],
  );
  return null;
}

function Menu({ onEditor }: { onEditor: (editor: LexicalEditor) => void }) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    onEditor(editor);
  }, [editor, onEditor]);
  const triggerFn = useBasicTypeaheadTriggerMatch('/', { minLength: 0 });
  const [query, setQuery] = useState<string | null>(null);
  const all = useMemo(
    () => [
      new Option('Jupyter Cell', () => undefined),
      new Option('Unavailable Block', () => undefined, true),
      new Option('Paragraph', () => undefined),
      new Option('Heading 1', () =>
        editor.update(() => {
          const selection = $getSelection();
          if ($isRangeSelection(selection)) {
            $setBlocksType(selection, () => $createHeadingNode('h1'));
          }
        }),
      ),
    ],
    [editor],
  );
  const options = useMemo(
    () =>
      all.filter(option =>
        option.title.toLowerCase().includes((query ?? '').toLowerCase()),
      ),
    [all, query],
  );
  return (
    <BlockPickerMenu<Option>
      options={options}
      triggerFn={triggerFn}
      onQueryChange={setQuery}
      onSelectOption={(
        option: Option,
        node: TextNode | null,
        closeMenu: () => void,
      ) =>
        editor.update(() => {
          node?.remove();
          option.onSelect();
          closeMenu();
        })
      }
    />
  );
}

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  highlights.clear();
});

async function mount(): Promise<{ editor: LexicalEditor; taken: string[] }> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const taken: string[] = [];
  let editor: LexicalEditor | null = null;
  await act(async () => {
    root!.render(
      <ThemeProvider>
        <LexicalComposer
          initialConfig={{
            namespace: 'block-picker-test',
            nodes: [HeadingNode],
            onError: error => {
              throw error;
            },
          }}
        >
          <RichTextPlugin
            contentEditable={<ContentEditable />}
            ErrorBoundary={LexicalErrorBoundary}
          />
          <GreedyArrows taken={taken} />
          <Menu onEditor={e => (editor = e)} />
        </LexicalComposer>
      </ThemeProvider>,
    );
  });
  return { editor: editor!, taken };
}

/** Type `text` in a paragraph of its own, the caret after it. */
async function typeInNewParagraph(editor: LexicalEditor, text: string) {
  await act(async () => {
    editor.getRootElement()?.focus();
    editor.update(() => {
      const paragraph = $createParagraphNode();
      const node = $createTextNode(text);
      paragraph.append(node);
      $getRoot().append(paragraph);
      node.select(text.length, text.length);
    });
  });
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

async function press(
  editor: LexicalEditor,
  command:
    | typeof KEY_ARROW_DOWN_COMMAND
    | typeof KEY_ARROW_UP_COMMAND
    | typeof KEY_ENTER_COMMAND
    | typeof KEY_ESCAPE_COMMAND,
  key: string,
) {
  let handled = false;
  await act(async () => {
    handled = editor.dispatchCommand(
      command,
      new KeyboardEvent('keydown', { key, cancelable: true }),
    );
  });
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  return handled;
}

const highlighted = () =>
  document.querySelector('[role=option][aria-selected=true]')?.textContent ??
  null;

const hiddenText = () =>
  highlights
    .get(HIDDEN_QUERY_HIGHLIGHT)
    ?.ranges.map(range => range.toString())
    .join('') ?? null;

/** The text of the document's last block, where the test typed. */
const documentText = (editor: LexicalEditor) =>
  editor
    .getEditorState()
    .read(() => $getRoot().getLastChild()?.getTextContent() ?? '');

describe('the block menu', () => {
  it('takes the arrows while open, ahead of a block that would take them, and passes over a disabled option', async () => {
    const { editor, taken } = await mount();
    await typeInNewParagraph(editor, '/');
    expect(document.querySelectorAll('[role=option]')).toHaveLength(4);
    expect(highlighted()).toBe('Jupyter Cell');

    // Down from Jupyter Cell: the next option is disabled, Paragraph follows.
    expect(await press(editor, KEY_ARROW_DOWN_COMMAND, 'ArrowDown')).toBe(true);
    expect(highlighted()).toBe('Paragraph');
    expect(await press(editor, KEY_ARROW_DOWN_COMMAND, 'ArrowDown')).toBe(true);
    expect(highlighted()).toBe('Heading 1');
    // Up twice: over the disabled option again, back to Jupyter Cell.
    await press(editor, KEY_ARROW_UP_COMMAND, 'ArrowUp');
    await press(editor, KEY_ARROW_UP_COMMAND, 'ArrowUp');
    expect(highlighted()).toBe('Jupyter Cell');
    expect(taken).toEqual([]);

    // Enter picks: Heading 1, the trigger gone.
    await press(editor, KEY_ARROW_DOWN_COMMAND, 'ArrowDown');
    await press(editor, KEY_ARROW_DOWN_COMMAND, 'ArrowDown');
    expect(highlighted()).toBe('Heading 1');
    await press(editor, KEY_ENTER_COMMAND, 'Enter');
    expect(document.querySelectorAll('[role=option]')).toHaveLength(0);
    expect(editor.getRootElement()?.querySelector('h1')).not.toBeNull();
    expect(documentText(editor)).not.toContain('/');
    expect(hiddenText()).toBeNull();

    // Closed, the arrows are the document's again.
    await press(editor, KEY_ARROW_DOWN_COMMAND, 'ArrowDown');
    expect(taken).toEqual(['down']);
  });

  it('hides what is typed after the trigger, shows it in the menu, and gives it back on Escape', async () => {
    const { editor } = await mount();
    await typeInNewParagraph(editor, 'Costs /par');
    expect(highlighted()).toBe('Paragraph');
    expect(document.querySelector('[data-typeahead-query]')?.textContent).toBe(
      '/par',
    );
    expect(hiddenText()).toBe('/par');
    // The document itself is unchanged: hidden is only how it is drawn.
    expect(documentText(editor)).toBe('Costs /par');

    await press(editor, KEY_ESCAPE_COMMAND, 'Escape');
    expect(document.querySelectorAll('[role=option]')).toHaveLength(0);
    expect(hiddenText()).toBeNull();
    expect(documentText(editor)).toBe('Costs /par');
  });

  it('shows what is typed when nothing matches it, since no menu is drawn', async () => {
    const { editor } = await mount();
    await typeInNewParagraph(editor, '/zzz');
    expect(document.querySelectorAll('[role=option]')).toHaveLength(0);
    expect(hiddenText()).toBeNull();
    expect(documentText(editor)).toBe('/zzz');
  });

  it('removes what was typed when an option is picked', async () => {
    const { editor } = await mount();
    await typeInNewParagraph(editor, '/head');
    expect(hiddenText()).toBe('/head');
    await press(editor, KEY_ENTER_COMMAND, 'Enter');
    expect(documentText(editor)).toBe('');
    expect(editor.getRootElement()?.querySelector('h1')).not.toBeNull();
    expect(hiddenText()).toBeNull();
  });
});

describe('the highlight over disabled options', () => {
  it('goes on the way it was going, wrapping round', () => {
    const disabled = [false, true, false, true];
    expect(enabledIndex(disabled, 1, 1)).toBe(2);
    expect(enabledIndex(disabled, 1, -1)).toBe(0);
    expect(enabledIndex(disabled, 3, 1)).toBe(0);
    expect(enabledIndex(disabled, 3, -1)).toBe(2);
    expect(enabledIndex([true, true], 0, 1)).toBeNull();
    expect(stepBetween(0, 1, 4)).toBe(1);
    expect(stepBetween(2, 1, 4)).toBe(-1);
    expect(stepBetween(3, 0, 4)).toBe(1);
    expect(stepBetween(0, 3, 4)).toBe(-1);
    expect(stepBetween(null, 1, 4)).toBe(1);
  });
});
