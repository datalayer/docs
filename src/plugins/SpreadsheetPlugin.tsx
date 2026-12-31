/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import type { JSX } from 'react';
import { useEffect } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { registerSpreadsheet } from '../extensions/SpreadsheetExtension';

export { INSERT_SPREADSHEET_COMMAND } from '../extensions/SpreadsheetExtension';

/** `SpreadsheetExtension` for an editor built with `LexicalComposer`. */
export const SpreadsheetPlugin = (): JSX.Element | null => {
  const [editor] = useLexicalComposerContext();
  useEffect(() => registerSpreadsheet(editor), [editor]);
  return null;
};

export default SpreadsheetPlugin;
