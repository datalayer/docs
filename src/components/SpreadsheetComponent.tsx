/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A spreadsheet block, drawn and edited in place.
 *
 * `@datalayer/cells`' grid with its toolbar, formula bar and sheet tabs, in
 * the page's theme and colour mode. While the document is editable, so is
 * the grid: each change (an edit, an undo in the grid, a chart, a sheet
 * added) is written back to the block a moment after it is made, so the
 * document saves the workbook with everything else. Read-only, the
 * toolbar and the formula bar are not shown and nothing can change.
 *
 * The grid keeps its keys, pointer, clipboard and typing to itself
 * (`useKeptEvents`): the editor around it would otherwise move its caret,
 * delete the block or take the text typed into a cell.
 *
 * Loaded on demand by `SpreadsheetNode`, with the spreadsheet it brings.
 *
 * @module components/SpreadsheetComponent
 */

import type { JSX } from 'react';
import type { ElementFormatType, NodeKey } from 'lexical';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Card } from '@datalayer/primer-addons';
import { BlockWithAlignableContents } from '@lexical/react/LexicalBlockWithAlignableContents';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { useLexicalEditable } from '@lexical/react/useLexicalEditable';
import { $getNodeByKey } from 'lexical';
import {
  CellsProvider,
  Spreadsheet,
  createCellsModel,
  type CellsWorkbook,
} from '@datalayer/cells';
import { CellsChartsPlugin } from '@datalayer/cells/charts';
import { FormulaBar, SheetTabs, Toolbar } from '@datalayer/cells/chrome';
import { $isSpreadsheetNode } from '../nodes/SpreadsheetNode';
import { useKeptEvents } from './useKeptEvents';

type SpreadsheetComponentProps = Readonly<{
  className: Readonly<{ base: string; focus: string }>;
  format: ElementFormatType | null;
  nodeKey: NodeKey;
  workbook: CellsWorkbook;
  height: number;
}>;

/** How long after the last change the workbook is written to the block. */
const WRITE_DELAY_MS = 300;

export default function SpreadsheetComponent({
  className,
  format,
  nodeKey,
  workbook,
  height,
}: SpreadsheetComponentProps): JSX.Element {
  const [editor] = useLexicalComposerContext();
  const readOnly = !useLexicalEditable();
  const frame = useKeptEvents();

  /*
   * The model is made from the workbook once, then edited in place. The
   * block's workbook changes each time the grid writes to it; that is the
   * model's own state coming back, and does not remake it. Any other change
   * — an undo in the document, a collaborator's edit — does.
   */
  const written = useRef<CellsWorkbook>(workbook);
  const [source, setSource] = useState<CellsWorkbook>(workbook);
  useEffect(() => {
    if (workbook !== written.current) {
      written.current = workbook;
      setSource(workbook);
    }
  }, [workbook]);

  const model = useMemo(
    () =>
      createCellsModel({
        data: source,
        readOnly,
        plugins: [CellsChartsPlugin],
      }),
    [source, readOnly],
  );

  useEffect(() => {
    if (readOnly) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const write = () => {
      timer = undefined;
      const next = model.toJSON();
      written.current = next;
      editor.update(() => {
        const node = $getNodeByKey(nodeKey);
        if ($isSpreadsheetNode(node)) {
          node.setWorkbook(next);
        }
      });
    };
    const unsubscribe = model.subscribe(transaction => {
      const edited =
        transaction.origin === 'local' ||
        transaction.origin === 'undo' ||
        transaction.origin === 'redo';
      if (!edited || transaction.patches.length === 0) {
        return;
      }
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      timer = setTimeout(write, WRITE_DELAY_MS);
    });
    return () => {
      unsubscribe();
      if (timer !== undefined) {
        clearTimeout(timer);
        write();
      }
    };
  }, [editor, model, nodeKey, readOnly]);

  return (
    <BlockWithAlignableContents
      className={className}
      format={format}
      nodeKey={nodeKey}
    >
      <div
        ref={frame}
        data-lexical-spreadsheet-block=""
        style={{ width: '100%' }}
      >
        <Card
          border
          shadow="none"
          variant="default"
          sx={{ p: 0, overflow: 'hidden' }}
        >
          <CellsProvider model={model}>
            <Box sx={{ display: 'flex', flexDirection: 'column' }}>
              {!readOnly && <Toolbar aria-label="Spreadsheet toolbar" />}
              {!readOnly && <FormulaBar />}
              <Box sx={{ position: 'relative', height: `${height}px` }}>
                <Spreadsheet
                  model={model}
                  theme="auto"
                  colorMode="auto"
                  aria-label="Spreadsheet"
                />
              </Box>
              <SheetTabs />
            </Box>
          </CellsProvider>
        </Card>
      </div>
    </BlockWithAlignableContents>
  );
}
