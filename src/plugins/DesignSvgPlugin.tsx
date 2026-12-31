/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import type { JSX } from 'react';
import { useEffect } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { registerDesignSvg } from '../extensions/DesignSvgExtension';

export { INSERT_DESIGN_SVG_COMMAND } from '../extensions/DesignSvgExtension';

/** `DesignSvgExtension` for an editor built with `LexicalComposer`. */
export const DesignSvgPlugin = (): JSX.Element | null => {
  const [editor] = useLexicalComposerContext();
  useEffect(() => registerDesignSvg(editor), [editor]);
  return null;
};

export default DesignSvgPlugin;
