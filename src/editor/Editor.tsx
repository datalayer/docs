/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The reference editor of this package, built with Lexical extensions.
 *
 * The document is `JupyterLexicalExtension`; what is this editor's own — its
 * namespace, the theme the stylesheet styles, focus on mount, the initial
 * state — is the root extension made in `createEditorExtension`. What still
 * renders as a React plug-in is what needs the host's DOM or context: the
 * toolbar and the floating menus that hang off an anchor element, the table
 * menus, the comments panel, the notebook loader, the collaboration.
 *
 * A collaborative document takes one prop, `collaboration`: a `document`
 * room of `@datalayer/loro-sync` the host joined, or the options of one to
 * join. The room's code is loaded then, and only then.
 *
 * @module editor/Editor
 */

import { Suspense, lazy, useState, useEffect, useMemo } from 'react';
import {
  configExtension,
  defineExtension,
  type AnyLexicalExtensionArgument,
  type InitialEditorStateType,
} from 'lexical';
import { AutoFocusExtension } from '@lexical/extension';
import { HistoryExtension } from '@lexical/history';
import { Flash } from '@primer/react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { LexicalExtensionComposer } from '@lexical/react/LexicalExtensionComposer';
import { useExtensionComponent } from '@lexical/react/useExtensionComponent';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { INotebookContent } from '@jupyterlab/nbformat';
import {
  useJupyter,
  OnSessionConnection,
  type Lite,
} from '@datalayer/jupyter-react';
import {
  CodeActionMenuPlugin,
  CommentPlugin,
  DraggableBlockPlugin,
  FloatingLinkEditorPlugin,
  FloatingTextFormatToolbarPlugin,
  NbformatContentPlugin,
  TableActionMenuPlugin,
  TableCellResizerPlugin,
  TableHoverActionsV2Plugin,
  TableOfContentsPlugin,
  TreeViewPlugin,
  ScrollToTopPlugin,
} from '../plugins';
import { ToolbarPlugin } from '../plugins/ToolbarPlugin';
import { LexicalStatePlugin } from '../plugins/LexicalStatePlugin';
import {
  ComponentPickerMenuExtension,
  JupyterInputOutputExtension,
  JupyterLexicalExtension,
} from '../extensions';
import { commentTheme } from '../themes';
import { DocumentSkeleton } from '../components/DocumentSkeleton';
import { useLexical } from '../context';
import { CommentsProvider } from '../context/CommentsContext';
import {
  DocBlocksContext,
  checkDocBlocks,
  docBlockExtensions,
  type DocBlock,
} from '../context/DocBlocksContext';
import { ToolbarContext } from '../context/ToolbarContext';
import { LexicalConfigProvider } from '../context/LexicalConfigContext';
import { collaborationKey, type DocCollaboration } from '../collaboration/room';
import {
  EditorCollaborationContext,
  NO_COLLABORATION,
} from '../collaboration/state';
import type { EditorCollaborationReport } from '../collaboration/EditorCollaboration';

// The room, its binding and the CRDT under them: loaded for a collaborative
// document, never for one edited alone.
const EditorCollaboration = lazy(
  () => import('../collaboration/EditorCollaboration'),
);

type Props = {
  /** Unique identifier for this Lexical document (required for tool operations) */
  id?: string;
  /** Service manager for kernel operations (required when id is provided) */
  serviceManager?: any;
  notebook?: INotebookContent;
  onSessionConnection?: OnSessionConnection;
  runtimeEnabled?: boolean;
  /**
   * A kernel in the browser for the cells: `true` for Pyodide, or any
   * JupyterLite kernel package (jupyter-react's `lite`).
   */
  lite?: Lite;
  /** Lexical's state tree under the editor, for development: off unless asked. */
  treeView?: boolean;
  initialEditorState?: InitialEditorStateType;
  /**
   * More of the document, or the bundled parts configured: what only the
   * host knows, such as
   * `configExtension(MarkdownShortcutsExtension, { transformers })`.
   * Keep the array stable — the editor is rebuilt when it changes.
   */
  extensions?: AnyLexicalExtensionArgument[];
  /**
   * Blocks the host adds to the insert menus (the `/` menu and the toolbar's
   * *Insert*), after the editor's own; the editor is built with the Lexical
   * extensions they name. Keep the array stable, as `extensions`.
   */
  blocks?: readonly DocBlock[];
  /**
   * The document as a room, edited with others: a `document` room of
   * `@datalayer/loro-sync` the host joined (and closes), or the options of
   * one the editor joins while it is mounted (`{url, id, token, user}`).
   * Absent, the document is edited alone, from `initialEditorState`.
   *
   * The room says what the editor holds: `initialEditorState` is not read.
   * The others are listed in the editor's header, their carets and
   * selections drawn in the text; a `view` room makes the editor read-only,
   * and the header says so.
   */
  collaboration?: DocCollaboration;
};

const NO_BLOCKS: readonly DocBlock[] = [];

/** A room that has not reported yet: nothing is drawn but the skeleton. */
const WAITING_FOR_THE_ROOM = { ...NO_COLLABORATION, active: true };

export const EDITOR_NAMESPACE = 'Jupyter Lexical Example';

const PLACEHOLDER_TEXT = 'Code and analyse data.';

/**
 * The root extension of this editor: the shared document plus this editor's
 * own choices. `initialEditorState` left `undefined` gives an empty paragraph
 * to type in; `null` leaves the document empty for a room to fill. `extensions` are the host's own additions and configurations,
 * after the bundle so that a `configExtension` of one of its parts applies.
 *
 * Keep the result stable — the composer rebuilds the editor whenever it
 * changes — which is what the `useMemo` in `Editor` is for.
 */
export function createEditorExtension(
  initialEditorState?: InitialEditorStateType,
  extensions: AnyLexicalExtensionArgument[] = [],
) {
  return defineExtension({
    name: '@datalayer/docs/Editor',
    namespace: EDITOR_NAMESPACE,
    theme: commentTheme,
    dependencies: [JupyterLexicalExtension, AutoFocusExtension, ...extensions],
    $initialEditorState: initialEditorState,
  });
}

/**
 * The plug-ins that need a kernel: placed here, where the kernel is, through
 * the output components of their extensions.
 */
const RuntimePlugins = ({
  runtimeEnabled,
  lite,
  onSessionConnection,
}: {
  runtimeEnabled: boolean;
  lite?: Lite;
  onSessionConnection?: OnSessionConnection;
}) => {
  const { defaultKernel } = useJupyter({
    startDefaultKernel: runtimeEnabled,
    lite,
  });
  // Each is the `Component` of its extension's output: built once when the
  // editor is, and the same object on every render. The static-components
  // rule cannot see through the hook and takes them for components made
  // during render, which would reset their state; these do not.
  const JupyterInputOutput = useExtensionComponent(JupyterInputOutputExtension);
  const ComponentPickerMenu = useExtensionComponent(
    ComponentPickerMenuExtension,
  );

  return (
    <>
      {runtimeEnabled && (
        <JupyterInputOutput
          kernel={defaultKernel}
          onSessionConnection={onSessionConnection}
        />
      )}
      <ComponentPickerMenu kernel={defaultKernel} />
    </>
  );
};

function Placeholder() {
  return <div className="editor-placeholder">{PLACEHOLDER_TEXT}</div>;
}

const EditorContextPlugin = () => {
  const { setEditor } = useLexical();
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    setEditor(editor);
    //    return () => setEditor(undefined);
  }, [editor, setEditor]);
  return null;
};

export function EditorContainer(props: Props) {
  const {
    id,
    notebook,
    onSessionConnection,
    collaboration,
    runtimeEnabled = true,
    lite,
    treeView = false,
  } = props;
  const [editor] = useLexicalComposerContext();
  const [activeEditor, setActiveEditor] = useState(editor);
  const [isLinkEditMode, setIsLinkEditMode] = useState<boolean>(false);
  const [floatingAnchorElem, setFloatingAnchorElem] =
    useState<HTMLDivElement | null>(null);
  // A collaborative document is not here until its room has sent it: an
  // editor drawn before that is an empty page with a placeholder for a
  // document that exists. Without collaboration the state is known at mount
  // and there is nothing to wait for.
  // What the room reports is kept with the collaboration it is about, so
  // another room starts waiting again.
  const [reported, setReported] = useState<EditorCollaborationReport>();
  const [header, setHeader] = useState<HTMLDivElement | null>(null);
  const state = !collaboration
    ? NO_COLLABORATION
    : reported && reported.key === collaborationKey(collaboration)
      ? reported
      : WAITING_FOR_THE_ROOM;
  const initialized = !collaboration || state.initialized;

  const onRef = (_floatingAnchorElem: HTMLDivElement) => {
    if (_floatingAnchorElem !== null) {
      setFloatingAnchorElem(_floatingAnchorElem);
    }
  };

  return (
    <EditorCollaborationContext.Provider value={state}>
      <div className="editor-container">
        {collaboration && (
          <div
            className="editor-collaboration"
            ref={setHeader}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              minHeight: 28,
              padding: '4px 8px',
            }}
          />
        )}
        <ToolbarPlugin
          editor={editor}
          activeEditor={activeEditor}
          setActiveEditor={setActiveEditor}
          setIsLinkEditMode={setIsLinkEditMode}
        />
        <div className="editor-inner">
          {collaboration && (
            <Suspense fallback={null}>
              <EditorCollaboration
                collaboration={collaboration}
                header={header}
                onState={setReported}
              />
            </Suspense>
          )}
          {state.error ? (
            // The room stopped for good (refused, another kind): said, not retried.
            <Flash variant="danger">{state.error}</Flash>
          ) : initialized ? (
            <div className="editor-scroller">
              <div className="editor" ref={onRef}>
                <ContentEditable
                  className="editor-input"
                  placeholder={<Placeholder />}
                  aria-placeholder={PLACEHOLDER_TEXT}
                />
              </div>
            </div>
          ) : (
            <DocumentSkeleton maxWidth="100%" />
          )}
          {treeView && <TreeViewPlugin />}
          {id && <LexicalStatePlugin />}
          <TableCellResizerPlugin />
          <TableActionMenuPlugin />
          <TableHoverActionsV2Plugin />
          <RuntimePlugins
            runtimeEnabled={runtimeEnabled}
            lite={lite}
            onSessionConnection={onSessionConnection}
          />
          <NbformatContentPlugin notebook={notebook} />
          <CodeActionMenuPlugin />
          <EditorContextPlugin />
          <TableOfContentsPlugin />
          <ScrollToTopPlugin />
          <CommentPlugin />
          {floatingAnchorElem && (
            <>
              <DraggableBlockPlugin anchorElem={floatingAnchorElem} />
              <FloatingLinkEditorPlugin
                anchorElem={floatingAnchorElem}
                isLinkEditMode={isLinkEditMode}
                setIsLinkEditMode={setIsLinkEditMode}
              />
              <FloatingTextFormatToolbarPlugin
                anchorElem={floatingAnchorElem}
                setIsLinkEditMode={setIsLinkEditMode}
              />
            </>
          )}
        </div>
      </div>
    </EditorCollaborationContext.Provider>
  );
}

export function Editor(props: Props) {
  const {
    id,
    serviceManager,
    collaboration,
    initialEditorState,
    extensions,
    blocks = NO_BLOCKS,
  } = props;

  // The host's extensions, then what its blocks need: stable while both are.
  const allExtensions = useMemo(() => {
    checkDocBlocks(blocks);
    const needed = docBlockExtensions(blocks).filter(
      extension => !extensions?.includes(extension),
    );
    return needed.length ? [...(extensions ?? []), ...needed] : extensions;
  }, [extensions, blocks]);

  // A room says what the editor holds: the editor starts with nothing, and
  // undo is the room's (it undoes the local person's changes only), not
  // Lexical's history. Keyed on whether there is a room, not on which: the
  // editor is not rebuilt for options made again on a render.
  const collaborative = collaboration !== undefined;
  const extension = useMemo(
    () =>
      collaborative
        ? createEditorExtension(null, [
            ...(allExtensions ?? []),
            configExtension(HistoryExtension, { disabled: true }),
          ])
        : createEditorExtension(initialEditorState, allExtensions),
    [collaborative, initialEditorState, allExtensions],
  );

  // The content editable is rendered by EditorContainer, where the floating
  // menus can anchor to it: hence `contentEditable={null}` on the composer.
  const content = (
    <LexicalExtensionComposer extension={extension} contentEditable={null}>
      <CommentsProvider>
        <DocBlocksContext.Provider value={blocks}>
          <ToolbarContext>
            <div className="editor-shell">
              <EditorContainer {...props} />
            </div>
          </ToolbarContext>
        </DocBlocksContext.Provider>
      </CommentsProvider>
    </LexicalExtensionComposer>
  );

  // Only wrap with config provider if id is provided (for tool operations)
  return id ? (
    <LexicalConfigProvider lexicalId={id} serviceManager={serviceManager}>
      {content}
    </LexicalConfigProvider>
  ) : (
    content
  );
}

export default Editor;
