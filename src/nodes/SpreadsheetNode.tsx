/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A spreadsheet in the document: a workbook drawn and edited by
 * `@datalayer/cells`.
 *
 * The block keeps the workbook itself — a `CellsWorkbook`, the same JSON a
 * `.cells` file holds — so the document carries its sheets, formulas,
 * styles and charts. A new block holds one empty sheet. While the document
 * is editable the grid is too, and every change to it is written back to
 * the block; otherwise it is shown read-only.
 *
 * The spreadsheet (its canvas grid, formula engine and charts) is fetched
 * when a spreadsheet is first drawn, not with the editor.
 *
 * @module nodes/SpreadsheetNode
 */

import type { JSX } from 'react';
import type { CellsWorkbook, JsonValue } from '@datalayer/cells';
import type {
  DOMConversionMap,
  DOMConversionOutput,
  DOMExportOutput,
  EditorConfig,
  ElementFormatType,
  LexicalEditor,
  LexicalNode,
  NodeKey,
  Spread,
} from 'lexical';
import {
  DecoratorBlockNode,
  type SerializedDecoratorBlockNode,
} from '@lexical/react/LexicalDecoratorBlockNode';
import { Suspense, lazy } from 'react';

const SpreadsheetComponent = lazy(
  () => import('../components/SpreadsheetComponent'),
);

/** A workbook of one empty sheet, for a block just inserted. */
export function newSpreadsheetWorkbook(): CellsWorkbook {
  return {
    version: 1,
    sheets: [{ id: 's1', name: 'Sheet1', rows: {} }],
  };
}

/** How tall the grid is, in pixels, unless the block says otherwise. */
export const SPREADSHEET_DEFAULT_HEIGHT = 360;

export type SerializedSpreadsheetNode = Spread<
  {
    workbook: CellsWorkbook;
    height?: number;
    type: 'spreadsheet';
    version: 1;
  },
  SerializedDecoratorBlockNode
>;

/** The payload of `INSERT_SPREADSHEET_COMMAND`. */
export type SpreadsheetPayload = Readonly<{
  workbook?: CellsWorkbook;
  height?: number;
}>;

/** A cell's value as text, for the copy of a sheet written outside the editor. */
function cellText(value: JsonValue | undefined): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'object') {
    return value.error;
  }
  return String(value);
}

function $convertSpreadsheetElement(
  domNode: HTMLElement,
): DOMConversionOutput | null {
  const kept = domNode.getAttribute('data-lexical-spreadsheet');
  if (!kept) {
    return null;
  }
  try {
    const height = Number(domNode.getAttribute('data-height')) || undefined;
    return {
      node: $createSpreadsheetNode({
        workbook: JSON.parse(kept) as CellsWorkbook,
        height,
      }),
    };
  } catch {
    return null;
  }
}

export class SpreadsheetNode extends DecoratorBlockNode {
  __workbook: CellsWorkbook;
  __height: number | undefined;

  static getType(): string {
    return 'spreadsheet';
  }

  static clone(node: SpreadsheetNode): SpreadsheetNode {
    return new SpreadsheetNode(
      { workbook: node.__workbook, height: node.__height },
      node.__format,
      node.__key,
    );
  }

  static importJSON(serialized: SerializedSpreadsheetNode): SpreadsheetNode {
    const node = $createSpreadsheetNode({
      workbook: serialized.workbook,
      height: serialized.height,
    });
    node.setFormat(serialized.format);
    return node;
  }

  exportJSON(): SerializedSpreadsheetNode {
    return {
      ...super.exportJSON(),
      type: 'spreadsheet',
      version: 1,
      workbook: this.__workbook,
      ...(this.__height === undefined ? {} : { height: this.__height }),
    };
  }

  static importDOM(): DOMConversionMap | null {
    return {
      div: (domNode: HTMLElement) =>
        domNode.hasAttribute('data-lexical-spreadsheet')
          ? { conversion: $convertSpreadsheetElement, priority: 2 }
          : null,
    };
  }

  /**
   * Outside the editor a spreadsheet is a table of its first sheet's values,
   * with the workbook kept on the element so that pasting it back gives the
   * spreadsheet again.
   */
  exportDOM(): DOMExportOutput {
    const element = document.createElement('div');
    element.setAttribute(
      'data-lexical-spreadsheet',
      JSON.stringify(this.__workbook),
    );
    if (this.__height !== undefined) {
      element.setAttribute('data-height', String(this.__height));
    }
    const sheet = this.__workbook.sheets[0];
    if (sheet) {
      const rowIndexes = Object.keys(sheet.rows)
        .map(Number)
        .sort((a, b) => a - b);
      const colCount =
        Math.max(
          -1,
          ...rowIndexes.flatMap(row =>
            Object.keys(sheet.rows[String(row)].cells).map(Number),
          ),
        ) + 1;
      if (rowIndexes.length > 0 && colCount > 0) {
        const table = document.createElement('table');
        for (const row of rowIndexes) {
          const tr = document.createElement('tr');
          const cells = sheet.rows[String(row)].cells;
          for (let col = 0; col < colCount; col++) {
            const td = document.createElement('td');
            td.textContent = cellText(cells[String(col)]?.v);
            tr.appendChild(td);
          }
          table.appendChild(tr);
        }
        element.appendChild(table);
      }
    }
    return { element };
  }

  constructor(
    payload?: SpreadsheetPayload,
    format?: ElementFormatType,
    key?: NodeKey,
  ) {
    super(format, key);
    this.__workbook = payload?.workbook ?? newSpreadsheetWorkbook();
    this.__height = payload?.height;
  }

  getWorkbook(): CellsWorkbook {
    return this.getLatest().__workbook;
  }

  setWorkbook(workbook: CellsWorkbook): void {
    this.getWritable().__workbook = workbook;
  }

  getHeight(): number {
    return this.getLatest().__height ?? SPREADSHEET_DEFAULT_HEIGHT;
  }

  setHeight(height: number | undefined): void {
    this.getWritable().__height = height;
  }

  getTextContent(): string {
    return this.__workbook.sheets.map(sheet => sheet.name).join(', ');
  }

  updateDOM(): false {
    return false;
  }

  decorate(_editor: LexicalEditor, config: EditorConfig): JSX.Element {
    const embedBlockTheme = config.theme.embedBlock || {};
    return (
      <Suspense fallback={null}>
        <SpreadsheetComponent
          className={{
            base: embedBlockTheme.base || '',
            focus: embedBlockTheme.focus || '',
          }}
          format={this.__format}
          nodeKey={this.getKey()}
          workbook={this.__workbook}
          height={this.__height ?? SPREADSHEET_DEFAULT_HEIGHT}
        />
      </Suspense>
    );
  }

  isTopLevel(): true {
    return true;
  }
}

/** A spreadsheet block: `workbook`, or one empty sheet when none is given. */
export function $createSpreadsheetNode(
  payload?: SpreadsheetPayload,
): SpreadsheetNode {
  return new SpreadsheetNode(payload);
}

export function $isSpreadsheetNode(
  node: LexicalNode | null | undefined,
): node is SpreadsheetNode {
  return node instanceof SpreadsheetNode;
}
