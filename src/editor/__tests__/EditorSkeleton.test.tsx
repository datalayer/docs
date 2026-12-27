/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A collaborative document is drawn once its room has sent it: the skeleton
 * until then, never an empty editor with a placeholder in it. A room that
 * stopped for good is said. A document edited alone loads no room.
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { collaborationKey } from '../../collaboration/room';

const nullComponent = () => null;

/*
 * The collaboration is a fake that hands the test what the editor gave it,
 * so the test, not a websocket, says when the document arrived.
 */
const room: {
  loaded: number;
  collaboration?: any;
  header?: HTMLElement | null;
  onState?: (state: any) => void;
} = { loaded: 0 };
jest.mock('../../collaboration/EditorCollaboration', () => {
  room.loaded += 1;
  return {
    __esModule: true,
    default: (props: any) => {
      room.collaboration = props.collaboration;
      room.header = props.header;
      room.onState = props.onState;
      return null;
    },
  };
});
/*
 * Everything the editor hangs plugins on is out of scope: they pull the
 * notebook stack in at import time and none of them decide what is drawn.
 */
jest.mock('../../plugins', () => ({
  CodeActionMenuPlugin: nullComponent,
  CommentPlugin: nullComponent,
  DraggableBlockPlugin: nullComponent,
  FloatingLinkEditorPlugin: nullComponent,
  FloatingTextFormatToolbarPlugin: nullComponent,
  NbformatContentPlugin: nullComponent,
  ScrollToTopPlugin: nullComponent,
  TableActionMenuPlugin: nullComponent,
  TableCellResizerPlugin: nullComponent,
  TableHoverActionsV2Plugin: nullComponent,
  TableOfContentsPlugin: nullComponent,
  TreeViewPlugin: nullComponent,
}));
jest.mock('../../plugins/ToolbarPlugin', () => ({
  ToolbarPlugin: nullComponent,
}));
jest.mock('../../plugins/LexicalStatePlugin', () => ({
  LexicalStatePlugin: nullComponent,
}));
jest.mock('../../extensions', () => ({
  ComponentPickerMenuExtension: {},
  JupyterInputOutputExtension: {},
  JupyterLexicalExtension: {},
}));
jest.mock('@lexical/react/useExtensionComponent', () => ({
  useExtensionComponent: () => nullComponent,
}));
jest.mock('../../themes', () => ({ commentTheme: {} }));
jest.mock('../../context', () => ({
  useLexical: () => ({ setEditor: () => undefined }),
}));
jest.mock('../../context/CommentsContext', () => ({
  CommentsProvider: ({ children }: any) => children,
}));
jest.mock('../../context/ToolbarContext', () => ({
  ToolbarContext: ({ children }: any) => children,
}));
jest.mock('../../context/LexicalConfigContext', () => ({
  LexicalConfigProvider: ({ children }: any) => children,
}));
jest.mock('@datalayer/jupyter-react', () => {
  const react = jest.requireActual('react');
  return {
    useJupyter: () => ({ defaultKernel: undefined }),
    SkeletonRegion: ({ label, children }: any) =>
      react.createElement(
        'div',
        { role: 'status', 'aria-label': label, 'aria-busy': 'true' },
        children,
      ),
    EditorHeaderSkeleton: nullComponent,
  };
});
jest.mock('@datalayer/primer-addons', () => {
  const react = jest.requireActual('react');
  return {
    Box: ({ sx: _sx, children, ...rest }: any) =>
      react.createElement('div', rest, children),
    useColorPalette: () => ({ textLight: '#1f1904', isLight: true }),
  };
});
jest.mock('@primer/react/experimental', () => ({
  SkeletonBox: nullComponent,
  SkeletonText: nullComponent,
}));

import { EditorContainer } from '../Editor';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  room.collaboration = undefined;
  room.header = undefined;
  room.onState = undefined;
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

// The collaboration is loaded on first use: the render is awaited.
const show = async (element: React.ReactNode) => {
  await act(async () => {
    root.render(
      <LexicalComposer
        initialConfig={{
          namespace: 'skeleton-test',
          nodes: [],
          onError: (error: Error) => {
            throw error;
          },
        }}
      >
        {element}
      </LexicalComposer>,
    );
  });
  await act(async () => {});
};

const skeleton = () => host.querySelector('[role="status"]');
const editor = () => host.querySelector('.editor-input');

const USER = { id: 'u-ada', name: 'Ada Lovelace', color: '#8250df' };
const options = (id: string) => ({ url: 'ws://room', id, user: USER });
const report = (collaboration: unknown, state: object) =>
  act(() =>
    room.onState!({
      key: collaborationKey(collaboration as any),
      active: true,
      initialized: false,
      readOnly: false,
      ...state,
    }),
  );

describe('a document with no room', () => {
  // First: the collaboration module is not loaded by anything before it.
  it('is the editor at once, and loads no room', async () => {
    await show(<EditorContainer runtimeEnabled={false} />);
    expect(skeleton()).toBeNull();
    expect(editor()).not.toBeNull();
    expect(host.querySelector('.editor-collaboration')).toBeNull();
    expect(room.loaded).toBe(0);
  });
});

describe('a collaborative document', () => {
  it('is the skeleton until the room has sent it, then the editor', async () => {
    const collaboration = options('doc-1');
    await show(
      <EditorContainer collaboration={collaboration} runtimeEnabled={false} />,
    );
    expect(skeleton()?.getAttribute('aria-label')).toBe('Loading the document');
    expect(editor()).toBeNull();
    // The one prop reaches the collaboration as it was given, with the
    // header the people are drawn in.
    expect(room.collaboration).toBe(collaboration);
    expect(room.header).toBe(host.querySelector('.editor-collaboration'));
    expect(room.header).not.toBeNull();

    report(collaboration, { initialized: true, user: USER });
    expect(skeleton()).toBeNull();
    expect(editor()).not.toBeNull();
  });

  it('is not rebuilt for options made again, and waits again for another room', async () => {
    await show(
      <EditorContainer
        collaboration={options('doc-1')}
        runtimeEnabled={false}
      />,
    );
    report(options('doc-1'), { initialized: true });
    expect(editor()).not.toBeNull();

    // The same room, its options a new object: still the editor.
    await show(
      <EditorContainer
        collaboration={options('doc-1')}
        runtimeEnabled={false}
      />,
    );
    expect(editor()).not.toBeNull();

    await show(
      <EditorContainer
        collaboration={options('doc-2')}
        runtimeEnabled={false}
      />,
    );
    expect(skeleton()).not.toBeNull();
    expect(editor()).toBeNull();
  });

  it('says why a room stopped for good, in place of a skeleton that never ends', async () => {
    const collaboration = options('doc-1');
    await show(
      <EditorContainer collaboration={collaboration} runtimeEnabled={false} />,
    );
    report(collaboration, { error: 'This link does not open doc-1.' });
    expect(skeleton()).toBeNull();
    expect(editor()).toBeNull();
    expect(host.textContent).toContain('This link does not open doc-1.');
  });
});
