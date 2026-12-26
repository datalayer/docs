/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The spreadsheet block, headless.
 *
 * What a document holding one keeps and gives back: the insert command
 * answers, with one empty sheet or the workbook it is given, and the block
 * survives a trip through JSON and through HTML, which writes the first
 * sheet as a table. Drawing it — the canvas grid — is the browser's, and not
 * tested here.
 */

import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  buildEditorFromExtensions,
  type LexicalEditorWithDispose,
} from '@lexical/extension';
import { $generateNodesFromDOM } from '@lexical/html';
import { RichTextExtension } from '@lexical/rich-text';
import type { CellsWorkbook } from '@datalayer/cells';
import {
  $createParagraphNode,
  $getRoot,
  $insertNodes,
  $nodesOfType,
  defineExtension,
  type AnyLexicalExtension,
} from 'lexical';

// As in blocks.test: the notebook stack and the drawing modal are only
// reached when their blocks render, which nothing here does.
jest.mock('../../components/ExcalidrawModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@datalayer/jupyter-react', () => ({ __esModule: true }));

import { JupyterLexicalExtension } from '../JupyterLexicalExtension';
import {
  INSERT_SPREADSHEET_COMMAND,
  registerSpreadsheet,
  SpreadsheetExtension,
} from '../SpreadsheetExtension';
import {
  $createSpreadsheetNode,
  SPREADSHEET_DEFAULT_HEIGHT,
  SpreadsheetNode,
  newSpreadsheetWorkbook,
} from '../../nodes/SpreadsheetNode';

/** Two sheets: values, a formula with its cached value, and an error. */
const WORKBOOK: CellsWorkbook = {
  version: 1,
  sheets: [
    {
      id: 's1',
      name: 'Budget',
      rows: {
        '0': { cells: { '0': { v: 'Item' }, '1': { v: 'Cost' } } },
        '1': { cells: { '0': { v: 'Rent' }, '1': { v: 1200 } } },
        '3': {
          cells: {
            '0': { v: 'Total' },
            '1': { v: 1200, f: 'SUM(B2:B3)' },
            '2': { v: { error: '#DIV/0!' } },
          },
        },
      },
    },
    { id: 's2', name: 'Notes', rows: {} },
  ],
};

const editors: LexicalEditorWithDispose[] = [];

function build(
  extension: AnyLexicalExtension = Sheets,
): LexicalEditorWithDispose {
  const editor = buildEditorFromExtensions(extension);
  editors.push(editor);
  return editor;
}

/** Let the updates a command queued commit. */
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

afterEach(() => {
  while (editors.length > 0) {
    editors.pop()!.dispose();
  }
});

const Sheets = defineExtension({
  name: '[test-spreadsheet]',
  dependencies: [RichTextExtension, SpreadsheetExtension],
});

/** An editor with an empty paragraph selected, ready for an insert. */
function editorWithCaret(): LexicalEditorWithDispose {
  const editor = build();
  editor.update(
    () => {
      const paragraph = $createParagraphNode();
      $getRoot().append(paragraph);
      paragraph.select();
    },
    { discrete: true },
  );
  return editor;
}

describe('a new spreadsheet block', () => {
  it('holds one empty sheet at the default height', () => {
    const editor = build();
    editor.update(
      () => {
        const node = $createSpreadsheetNode();
        $getRoot().append(node);
        expect(node.getWorkbook()).toEqual(newSpreadsheetWorkbook());
        expect(node.getWorkbook().sheets).toHaveLength(1);
        expect(node.getHeight()).toBe(SPREADSHEET_DEFAULT_HEIGHT);
        expect(node.getTextContent()).toBe('Sheet1');
        expect(node.isTopLevel()).toBe(true);
      },
      { discrete: true },
    );
  });

  it('keeps the workbook and the height it is given', () => {
    const editor = build();
    editor.update(
      () => {
        const node = $createSpreadsheetNode({ workbook: WORKBOOK });
        $getRoot().append(node);
        node.setHeight(500);
        expect(node.getHeight()).toBe(500);
        expect(node.getTextContent()).toBe('Budget, Notes');
        const next = newSpreadsheetWorkbook();
        node.setWorkbook(next);
        expect(node.getWorkbook()).toBe(next);
      },
      { discrete: true },
    );
  });
});

describe('the insert command', () => {
  it('inserts an empty spreadsheet, and the workbook it is given', async () => {
    const editor = editorWithCaret();
    expect(editor.dispatchCommand(INSERT_SPREADSHEET_COMMAND, undefined)).toBe(
      true,
    );
    expect(
      editor.dispatchCommand(INSERT_SPREADSHEET_COMMAND, {
        workbook: WORKBOOK,
        height: 240,
      }),
    ).toBe(true);
    await settle();
    editor.getEditorState().read(() => {
      const sheets = $nodesOfType(SpreadsheetNode);
      expect(sheets).toHaveLength(2);
      const workbooks = sheets.map(node => node.getWorkbook());
      expect(workbooks).toContainEqual(newSpreadsheetWorkbook());
      expect(workbooks).toContainEqual(WORKBOOK);
      const given = sheets.find(node => node.getWorkbook().sheets.length === 2);
      expect(given?.getHeight()).toBe(240);
    });
  });

  it('refuses an editor without the node', () => {
    const bare = build(
      defineExtension({
        name: '[test-no-node]',
        dependencies: [RichTextExtension],
      }),
    );
    expect(() => registerSpreadsheet(bare)).toThrow(
      /SpreadsheetNode not registered/,
    );
  });
});

describe('a document holding a spreadsheet', () => {
  it('gives it back from its JSON', () => {
    const editor = build();
    editor.update(
      () => {
        $getRoot().append(
          $createSpreadsheetNode({ workbook: WORKBOOK, height: 420 }),
          $createSpreadsheetNode(),
        );
      },
      { discrete: true },
    );
    const state = editor.getEditorState().toJSON();
    const kept = (
      state.root.children as unknown as Array<Record<string, unknown>>
    ).filter(child => child.type === 'spreadsheet');
    expect(kept[0]).toMatchObject({
      type: 'spreadsheet',
      version: 1,
      height: 420,
    });
    // No height of its own: none written.
    expect('height' in kept[1]).toBe(false);

    const other = build();
    other.setEditorState(other.parseEditorState(JSON.stringify(state)));
    other.getEditorState().read(() => {
      const sheets = $nodesOfType(SpreadsheetNode);
      expect(sheets.map(node => node.getWorkbook())).toEqual([
        WORKBOOK,
        newSpreadsheetWorkbook(),
      ]);
      expect(sheets.map(node => node.getHeight())).toEqual([
        420,
        SPREADSHEET_DEFAULT_HEIGHT,
      ]);
    });
  });

  it('writes it as HTML, a table of its first sheet, it can read again', () => {
    const editor = build();
    let html = '';
    editor.update(
      () => {
        const node = $createSpreadsheetNode({
          workbook: WORKBOOK,
          height: 300,
        });
        $getRoot().append(node);
        const element = node.exportDOM().element as HTMLElement;
        const rows = Array.from(element.querySelectorAll('tr')).map(tr =>
          Array.from(tr.querySelectorAll('td')).map(td => td.textContent),
        );
        expect(rows).toEqual([
          ['Item', 'Cost', ''],
          ['Rent', '1200', ''],
          ['Total', '1200', '#DIV/0!'],
        ]);
        html = element.outerHTML;

        // An empty sheet writes no table.
        const empty = $createSpreadsheetNode().exportDOM()
          .element as HTMLElement;
        expect(empty.querySelector('table')).toBeNull();
      },
      { discrete: true },
    );

    const other = build();
    other.update(
      () => {
        const dom = new DOMParser().parseFromString(html, 'text/html');
        $getRoot().clear();
        $getRoot().select();
        $insertNodes($generateNodesFromDOM(other, dom));
      },
      { discrete: true },
    );
    other.getEditorState().read(() => {
      const sheets = $nodesOfType(SpreadsheetNode);
      expect(sheets).toHaveLength(1);
      expect(sheets[0].getWorkbook()).toEqual(WORKBOOK);
      expect(sheets[0].getHeight()).toBe(300);
    });
  });
});

/** The node types an extension brings, with everything it depends on. */
function nodeTypesOf(extension: AnyLexicalExtension): Set<string> {
  const seen = new Set<string>();
  const types = new Set<string>();
  const visit = (candidate: unknown) => {
    const ext = (
      Array.isArray(candidate) ? candidate[0] : candidate
    ) as AnyLexicalExtension;
    if (seen.has(ext.name)) {
      return;
    }
    seen.add(ext.name);
    const nodes = typeof ext.nodes === 'function' ? ext.nodes() : ext.nodes;
    for (const node of nodes ?? []) {
      if (typeof node === 'function') {
        types.add(node.getType());
      }
    }
    for (const dep of ext.dependencies ?? []) {
      visit(dep);
    }
  };
  visit(extension);
  return types;
}

describe('the bundled document', () => {
  it('has the spreadsheet block beside the deck', () => {
    const types = nodeTypesOf(JupyterLexicalExtension);
    expect(types.has(SpreadsheetNode.getType())).toBe(true);
    expect(types.has('deck')).toBe(true);
  });
});
