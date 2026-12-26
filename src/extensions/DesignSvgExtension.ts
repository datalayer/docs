/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Design SVGs, as a Lexical extension.
 *
 * Registers `DesignSvgNode` and answers `INSERT_DESIGN_SVG_COMMAND`
 * (payload: the SVG's name in the Datalayer design library, such as
 * `SvgDeckArtifact`) by inserting one at the nearest root. The `/` menu and
 * the Insert menu ask for the name with a picker of the library's SVGs.
 *
 * @module extensions/DesignSvgExtension
 */

import { $insertNodeToNearestRoot } from '@lexical/utils';
import {
  COMMAND_PRIORITY_EDITOR,
  createCommand,
  defineExtension,
  type LexicalCommand,
  type LexicalEditor,
} from 'lexical';
import { $createDesignSvgNode, DesignSvgNode } from '../nodes/DesignSvgNode';

/** Insert a design SVG block, the library's SVG of the name given. */
export const INSERT_DESIGN_SVG_COMMAND: LexicalCommand<string> = createCommand(
  'INSERT_DESIGN_SVG_COMMAND',
);

/**
 * Handle `INSERT_DESIGN_SVG_COMMAND` on `editor`.
 *
 * @returns The function that removes the handler again.
 */
export function registerDesignSvg(editor: LexicalEditor): () => void {
  if (!editor.hasNodes([DesignSvgNode])) {
    throw new Error('DesignSvgExtension: DesignSvgNode not registered on editor');
  }
  return editor.registerCommand<string>(
    INSERT_DESIGN_SVG_COMMAND,
    name => {
      if (!name) {
        throw new Error('INSERT_DESIGN_SVG_COMMAND needs the name of an SVG.');
      }
      $insertNodeToNearestRoot($createDesignSvgNode(name));
      return true;
    },
    COMMAND_PRIORITY_EDITOR,
  );
}

export const DesignSvgExtension = defineExtension({
  name: '@datalayer/docs/DesignSvg',
  nodes: () => [DesignSvgNode],
  register: registerDesignSvg,
});
