/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Spreadsheets, as a Lexical extension.
 *
 * Registers `SpreadsheetNode` and answers `INSERT_SPREADSHEET_COMMAND`
 * (payload: a workbook and a height, or nothing for one empty sheet) by
 * inserting one at the nearest root. The grid is edited in place.
 *
 * @module extensions/SpreadsheetExtension
 */

import { $insertNodeToNearestRoot } from '@lexical/utils';
import {
  COMMAND_PRIORITY_EDITOR,
  createCommand,
  defineExtension,
  type LexicalCommand,
  type LexicalEditor,
} from 'lexical';
import {
  $createSpreadsheetNode,
  SpreadsheetNode,
  type SpreadsheetPayload,
} from '../nodes/SpreadsheetNode';

/** Insert a spreadsheet block: the workbook given, or one empty sheet. */
export const INSERT_SPREADSHEET_COMMAND: LexicalCommand<
  SpreadsheetPayload | undefined
> = createCommand('INSERT_SPREADSHEET_COMMAND');

/**
 * Handle `INSERT_SPREADSHEET_COMMAND` on `editor`.
 *
 * @returns The function that removes the handler again.
 */
export function registerSpreadsheet(editor: LexicalEditor): () => void {
  if (!editor.hasNodes([SpreadsheetNode])) {
    throw new Error(
      'SpreadsheetExtension: SpreadsheetNode not registered on editor',
    );
  }
  return editor.registerCommand<SpreadsheetPayload | undefined>(
    INSERT_SPREADSHEET_COMMAND,
    payload => {
      $insertNodeToNearestRoot($createSpreadsheetNode(payload));
      return true;
    },
    COMMAND_PRIORITY_EDITOR,
  );
}

export const SpreadsheetExtension = defineExtension({
  name: '@datalayer/docs/Spreadsheet',
  nodes: () => [SpreadsheetNode],
  register: registerSpreadsheet,
});
