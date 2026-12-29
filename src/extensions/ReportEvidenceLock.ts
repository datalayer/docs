/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Evidence stays as the runs said it.
 *
 * A generated report marks every block it writes with where it came from, in
 * the block's `evidence` node state: the benchmark, its version, the launch,
 * the experiment, the run, the task and the analysis. Lexical keeps a node's
 * state through a load, a save and the collaboration binding, so the mark
 * stays on the block for as long as the block exists. A marked block is
 * locked — nothing is typed into it, formatted, pasted over, cut or deleted,
 * and the narrative beside it cannot swallow it from either side — while
 * what people write around it stays editable.
 *
 * The lock is part of the document, not of one host: every editor of the
 * room refuses the same edits, or one host's edit would change the evidence
 * for everyone. A document with no marked block pays a parent walk from the
 * caret per refused-command check and a look at the blocks an update touched.
 *
 * The refusals are command listeners at the highest priority, so they come
 * before rich text's own handling; and the locked blocks are taken out of
 * the page's editable content, so the browser puts no caret in them.
 *
 * @module extensions/ReportEvidenceLock
 */

import { mergeRegister } from '@lexical/utils';
import {
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $getState,
  $isElementNode,
  $isRangeSelection,
  $isRootNode,
  COMMAND_PRIORITY_CRITICAL,
  CONTROLLED_TEXT_INSERTION_COMMAND,
  CUT_COMMAND,
  DELETE_CHARACTER_COMMAND,
  DELETE_LINE_COMMAND,
  DELETE_WORD_COMMAND,
  DROP_COMMAND,
  FORMAT_ELEMENT_COMMAND,
  FORMAT_TEXT_COMMAND,
  INDENT_CONTENT_COMMAND,
  INSERT_LINE_BREAK_COMMAND,
  INSERT_PARAGRAPH_COMMAND,
  KEY_BACKSPACE_COMMAND,
  KEY_DELETE_COMMAND,
  OUTDENT_CONTENT_COMMAND,
  PASTE_COMMAND,
  REMOVE_TEXT_COMMAND,
  createState,
  type EditorState,
  type LexicalCommand,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type RangeSelection,
} from 'lexical';

export type EvidenceMark = Record<string, unknown>;

/** The node state a generated report writes on each of its blocks. */
export const evidenceState = createState('evidence', {
  parse: (value: unknown): EvidenceMark | null =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as EvidenceMark)
      : null,
});

/** Whether the node is, or is inside, a block of evidence. */
export function $isEvidence(node: LexicalNode | null | undefined): boolean {
  for (
    let current: LexicalNode | null = node ?? null;
    current !== null;
    current = current.getParent()
  ) {
    if ($getState(current, evidenceState) !== null) {
      return true;
    }
  }
  return false;
}

type Reach = 'backward' | 'forward' | null;

const blockOf = (node: LexicalNode): LexicalNode =>
  node.getTopLevelElement() ?? node;

const isAtStartOf = (
  selection: RangeSelection,
  block: LexicalNode,
): boolean => {
  const { anchor } = selection;
  if (anchor.offset !== 0) {
    return false;
  }
  const node = anchor.getNode();
  return (
    node.is(block) ||
    ($isElementNode(block) && block.getFirstDescendant()?.is(node) === true)
  );
};

const isAtEndOf = (selection: RangeSelection, block: LexicalNode): boolean => {
  const { anchor } = selection;
  const node = anchor.getNode();
  if (node.is(block)) {
    return $isElementNode(block) && anchor.offset === block.getChildrenSize();
  }
  return (
    $isElementNode(block) &&
    block.getLastDescendant()?.is(node) === true &&
    anchor.offset === node.getTextContentSize()
  );
};

/**
 * Whether an edit at the selection would change evidence: the selection is
 * in some, or a caret at the edge of a block would reach the evidence beside it.
 */
export function $editReachesEvidence(reach: Reach = null): boolean {
  const selection = $getSelection();
  if (selection === null) {
    return false;
  }
  if (selection.getNodes().some($isEvidence)) {
    return true;
  }
  if (
    reach === null ||
    !$isRangeSelection(selection) ||
    !selection.isCollapsed()
  ) {
    return false;
  }
  const block = blockOf(selection.anchor.getNode());
  if (reach === 'backward') {
    return (
      isAtStartOf(selection, block) && $isEvidence(block.getPreviousSibling())
    );
  }
  return isAtEndOf(selection, block) && $isEvidence(block.getNextSibling());
}

/** Lock or unlock the page element of one top-level block. */
function $markBlock(editor: LexicalEditor, block: LexicalNode): void {
  const element = editor.getElementByKey(block.getKey());
  if (!element) {
    return;
  }
  if ($isEvidence(block)) {
    element.setAttribute('contenteditable', 'false');
    element.setAttribute('data-evidence-locked', 'true');
  } else if (element.hasAttribute('data-evidence-locked')) {
    element.removeAttribute('contenteditable');
    element.removeAttribute('data-evidence-locked');
  }
}

/** Mark every top-level block. */
function markAllBlocks(editor: LexicalEditor, editorState: EditorState): void {
  editorState.read(() => {
    for (const block of $getRoot().getChildren()) {
      $markBlock(editor, block);
    }
  });
}

/**
 * Mark the top-level blocks an update touched.
 *
 * Lexical keeps the page element of a block it did not touch, so only a
 * touched block can have lost or need its lock. An update that touched the
 * root alone replaced the document (a new editor state, an undo): every
 * block is looked at then.
 */
function markTouchedBlocks(
  editor: LexicalEditor,
  editorState: EditorState,
  dirtyElements: Map<NodeKey, boolean>,
  dirtyLeaves: Set<NodeKey>,
): void {
  if (dirtyElements.size === 0 && dirtyLeaves.size === 0) {
    return;
  }
  if (
    dirtyLeaves.size === 0 &&
    dirtyElements.size === 1 &&
    dirtyElements.has('root')
  ) {
    markAllBlocks(editor, editorState);
    return;
  }
  editorState.read(() => {
    const visit = (key: NodeKey) => {
      const node = $getNodeByKey(key);
      if (node !== null && $isRootNode(node.getParent())) {
        $markBlock(editor, node);
      }
    };
    dirtyElements.forEach((_intentional, key) => visit(key));
    dirtyLeaves.forEach(visit);
  });
}

/**
 * Lock the evidence of a report on an editor.
 *
 * @param editor The editor to lock the evidence of.
 * @returns The function that removes the lock again.
 */
export function registerEvidenceLock(editor: LexicalEditor): () => void {
  const refuse = (command: LexicalCommand<unknown>, reach: Reach = null) =>
    editor.registerCommand(
      command,
      () => $editReachesEvidence(reach),
      COMMAND_PRIORITY_CRITICAL,
    );
  const refuseDeletion = (command: LexicalCommand<boolean>) =>
    editor.registerCommand(
      command,
      isBackward => $editReachesEvidence(isBackward ? 'backward' : 'forward'),
      COMMAND_PRIORITY_CRITICAL,
    );
  const refuseKey = (
    command: LexicalCommand<KeyboardEvent | null>,
    reach: Reach,
  ) =>
    editor.registerCommand(
      command,
      event => {
        if (!$editReachesEvidence(reach)) {
          return false;
        }
        event?.preventDefault();
        return true;
      },
      COMMAND_PRIORITY_CRITICAL,
    );
  return mergeRegister(
    refuse(CONTROLLED_TEXT_INSERTION_COMMAND as LexicalCommand<unknown>),
    refuse(INSERT_PARAGRAPH_COMMAND as LexicalCommand<unknown>),
    refuse(INSERT_LINE_BREAK_COMMAND as LexicalCommand<unknown>),
    refuse(FORMAT_TEXT_COMMAND as LexicalCommand<unknown>),
    refuse(FORMAT_ELEMENT_COMMAND as LexicalCommand<unknown>),
    refuse(INDENT_CONTENT_COMMAND as LexicalCommand<unknown>),
    refuse(OUTDENT_CONTENT_COMMAND as LexicalCommand<unknown>),
    refuse(PASTE_COMMAND as LexicalCommand<unknown>),
    refuse(CUT_COMMAND as LexicalCommand<unknown>),
    refuse(DROP_COMMAND as LexicalCommand<unknown>),
    refuse(REMOVE_TEXT_COMMAND as LexicalCommand<unknown>),
    refuseDeletion(DELETE_CHARACTER_COMMAND),
    refuseDeletion(DELETE_WORD_COMMAND),
    refuseDeletion(DELETE_LINE_COMMAND),
    refuseKey(
      KEY_BACKSPACE_COMMAND as LexicalCommand<KeyboardEvent | null>,
      'backward',
    ),
    refuseKey(
      KEY_DELETE_COMMAND as LexicalCommand<KeyboardEvent | null>,
      'forward',
    ),
    // The page is drawn whole when the editor gets its root element.
    editor.registerRootListener(root => {
      if (root !== null) {
        markAllBlocks(editor, editor.getEditorState());
      }
    }),
    editor.registerUpdateListener(
      ({ editorState, dirtyElements, dirtyLeaves }) =>
        markTouchedBlocks(editor, editorState, dirtyElements, dirtyLeaves),
    ),
  );
}
