/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Saving the drawing modal puts the drawing in the document: the insert
 * command opens the modal, its save inserts one `ExcalidrawNode` holding
 * the drawing, wrapped in a paragraph when it lands at the root.
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

import { describe, expect, it, jest } from '@jest/globals';
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { $getRoot, $nodesOfType, type LexicalEditor } from 'lexical';

// The modal saves one rectangle as soon as it is shown.
jest.mock('../../../components/ExcalidrawModal', () => {
  const { useEffect: useMountEffect } = jest.requireActual<
    typeof import('react')
  >('react');
  return {
    __esModule: true,
    default: ({
      onSave,
    }: {
      onSave: (e: unknown, a: unknown, f: unknown) => void;
    }) => {
      useMountEffect(() => {
        onSave([{ id: 'r', type: 'rectangle', isDeleted: false }], {}, {});
      }, []);
      return null;
    },
  };
});
jest.mock('../../../components/ExcalidrawComponent', () => ({
  __esModule: true,
  default: () => null,
}));

import { ExcalidrawNode } from '../../../nodes/ExcalidrawNode';
import {
  ExcalidrawPlugin,
  INSERT_EXCALIDRAW_COMMAND,
} from '../ExcalidrawPlugin';

function Capture({ onEditor }: { onEditor: (e: LexicalEditor) => void }) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    onEditor(editor);
  }, [editor, onEditor]);
  return null;
}

describe('inserting a drawing', () => {
  it('puts the saved drawing in the document', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let editor: LexicalEditor | undefined;
    await act(async () => {
      root.render(
        <LexicalComposer
          initialConfig={{
            namespace: 'test',
            nodes: [ExcalidrawNode],
            onError: (error: Error) => {
              throw error;
            },
          }}
        >
          <RichTextPlugin
            contentEditable={<ContentEditable />}
            ErrorBoundary={LexicalErrorBoundary}
          />
          <ExcalidrawPlugin />
          <Capture onEditor={e => (editor = e)} />
        </LexicalComposer>,
      );
    });
    await act(async () => {
      editor!.dispatchCommand(INSERT_EXCALIDRAW_COMMAND, undefined);
    });
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 50));
    });
    const drawings = editor!
      .getEditorState()
      .read(() => $nodesOfType(ExcalidrawNode).map(n => n.exportJSON().data));
    expect(drawings).toHaveLength(1);
    expect(JSON.parse(drawings[0]).elements).toHaveLength(1);
    editor!
      .getEditorState()
      .read(() => expect($getRoot().getChildrenSize()).toBe(1));
  });
});
