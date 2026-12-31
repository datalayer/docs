/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The second side of the split view: the open document once more, in an
 * editor of its own, on a connection of its own to the document's room.
 *
 * The room is the local server's for a document it keeps, and the
 * document's room on Datalayer for a document of a space.
 *
 * Nothing is shared with the first side but the room's server: this side
 * asks the door for itself (its own token), joins the room for itself (its
 * own Loro document, websocket and presence) and is somebody else in it
 * (`splitViewUser`: the same name, colour and avatar). What is typed on one
 * side reaches the other through the server.
 *
 * It is a view of the room and nothing more: it saves nothing (the room's
 * server keeps the document), it is not the editor the header's commands
 * and the agent's tools work on (no `id`), and it starts no kernel.
 *
 * Mounted while the view is split, and only then: unmounted, its room is
 * closed and its presence withdrawn.
 */

import type { JSX } from 'react';
import { Suspense, lazy } from 'react';
import { Flash, Spinner, Text } from '@primer/react';
import { Box } from '@datalayer/primer-addons';
import { splitViewUser } from '../../src/collaboration/splitViewState';
import { LexicalProvider } from '../../src/context/LexicalContext';
import { useDocBlocks, useDocsState, useOpenDoc } from '../../src/plugin';
import {
  useDocRoom,
  useDocRoomSource,
  type DocRoomState,
} from '../../src/plugin/useDocRoom';

const Editor = lazy(() => import('../../src/editor/Editor'));

export type SecondPaneProps = {
  /** The open document. */
  id: string;
  /** What its editors are keyed by: the document and how many times it was replaced. */
  editorKey: string;
};

export function SecondPane({ id, editorKey }: SecondPaneProps): JSX.Element {
  const { browserKernel } = useDocsState();
  const open = useOpenDoc();
  // The same door (the server's, or the space's for a document of a space),
  // asked as the second connection.
  const second = useDocRoomSource(open, editorKey, splitViewUser);
  const asked = useDocRoom(second.source, id, editorKey, second.room ?? id);
  const room: DocRoomState | undefined = second.error
    ? { error: second.error }
    : asked;
  // The nodes of the first editor's blocks: this one reads the same document.
  const blocks = useDocBlocks();
  return (
    <Box
      data-doc-second-pane={id}
      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <Text as="p" sx={{ m: 0, fontSize: 1, color: 'fg.muted' }}>
        A second connection to this document&apos;s room.
      </Text>
      <LexicalProvider key={editorKey}>
        <Suspense fallback={<Spinner size="medium" />}>
          {room?.error ? (
            <Flash variant="danger">{room.error}</Flash>
          ) : room?.options ? (
            <Editor
              collaboration={room.options}
              blocks={blocks}
              lite={browserKernel}
              runtimeEnabled={false}
            />
          ) : (
            <Spinner size="medium" />
          )}
        </Suspense>
      </LexicalProvider>
    </Box>
  );
}

export default SecondPane;
