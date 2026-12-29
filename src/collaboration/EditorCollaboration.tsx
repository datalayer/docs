/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The editor's collaboration: the room, the binding of the editor to it, and
 * who else is there.
 *
 * One room, so one websocket, per open document: the room is joined here
 * (or given by the host) and handed to the binding and to the list of
 * people alike. The carets and selections of the others are painted in the
 * text by the binding, each in its person's color under their name. The
 * people are drawn in the editor's header, through a portal: this module is
 * the only one that loads the CRDT, and the editor loads it on first use.
 *
 * The room is seeded by its server: nothing is bootstrapped from here.
 *
 * @module collaboration/EditorCollaboration
 */

import type { JSX } from 'react';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Label } from '@primer/react';
import { EyeIcon } from '@primer/octicons-react';
import { Box, Collaborators } from '@datalayer/primer-addons';
import {
  CollaborationContext,
  LoroCollaborationPlugin,
  type CollaborationContextType,
  type UnreadableDocumentError,
} from '@datalayer/loro-sync/lexical';
import {
  useCollaborators,
  useRoom,
  useRoomState,
} from '@datalayer/loro-sync/react';
import {
  collaborationKey,
  isDocRoom,
  type DocCollaboration,
  type DocRoom,
} from './room';
import {
  CollaborationSelfContext,
  type EditorCollaborationState,
} from './state';

export type EditorCollaborationReport = EditorCollaborationState & {
  /** Which collaboration this is the state of: `collaborationKey`. */
  key: unknown;
};

export type EditorCollaborationProps = {
  collaboration: DocCollaboration;
  /** Where the people and the access are drawn: the editor's header. */
  header: HTMLElement | null;
  /** Told the state of the room at each change. Keep it stable. */
  onState: (state: EditorCollaborationReport) => void;
};

/** Where a collaborator is, in words. */
const whereabouts = (
  selection: { anchor: string; focus: string } | null,
): string | undefined =>
  selection
    ? selection.anchor === selection.focus
      ? 'Has a caret in the document'
      : 'Has a selection in the document'
    : undefined;

function People({
  room,
  synced,
  readOnly,
  offline,
}: {
  room: DocRoom;
  synced: boolean;
  readOnly: boolean;
  offline: boolean;
}): JSX.Element {
  // The same array until presence changes: nothing is mapped again on a render.
  const present = useCollaborators(room);
  // In a split view the local person is listed too, first: read when
  // presence changes, the local person's own changes included.
  const listSelf = useContext(CollaborationSelfContext);
  const collaborators = useMemo(() => {
    const others = present.map(collaborator => ({
      id: collaborator.id,
      name: collaborator.name,
      color: collaborator.color,
      avatarUrl: collaborator.avatarUrl,
      focused: collaborator.focused,
      detail: whereabouts(collaborator.selection),
    }));
    if (!listSelf) {
      return others;
    }
    const self = room.presence.getUser();
    const local = room.presence.local();
    return [
      {
        id: self.id,
        name: self.name,
        color: self.color,
        avatarUrl: self.avatarUrl,
        focused: local?.focused === true,
        detail: whereabouts(local?.selection ?? null),
      },
      ...others,
    ];
  }, [present, listSelf, room]);
  return (
    <Box style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {offline && <Label variant="secondary">Reconnecting</Label>}
      {readOnly && (
        <Label variant="attention">
          <Box
            as="span"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <EyeIcon size={12} />
            View only
          </Box>
        </Label>
      )}
      <Collaborators collaborators={collaborators} loading={!synced} />
    </Box>
  );
}

export function EditorCollaboration({
  collaboration,
  header,
  onState,
}: EditorCollaborationProps): JSX.Element | null {
  const given = isDocRoom(collaboration) ? collaboration : null;
  // Joined here only when the host gave options: for as long as this is
  // mounted and the address and the document stay the same.
  const joined = useRoom<'document'>(
    given || isDocRoom(collaboration)
      ? null
      : { ...collaboration, kind: 'document' },
  );
  const givenState = useRoomState(given);
  const room: DocRoom | null = given ?? joined.room;
  const { status, synced, readOnly, error } = given ? givenState : joined;

  // The document is here once this room sent it; another room is waited for again.
  const [initializedRoom, setInitializedRoom] = useState<DocRoom | null>(null);
  const initialized = room !== null && initializedRoom === room;
  const onInitialization = useCallback(
    (isInitialized: boolean) => setInitializedRoom(isInitialized ? room : null),
    [room],
  );
  // The binding stopped: the room holds blocks this editor cannot read. Kept
  // with its room, as the document is: another room is read again.
  const [unreadable, setUnreadable] = useState<{
    room: DocRoom;
    error: UnreadableDocumentError;
  } | null>(null);
  const onError = useCallback(
    (bindingError: UnreadableDocumentError) => {
      if (room) {
        setUnreadable({ room, error: bindingError });
      }
    },
    [room],
  );

  // What the binding writes of its room, kept by this editor: two editors
  // on one page (a split view) do not write over each other's.
  const bound = useMemo<CollaborationContextType>(
    () => ({
      isCollabActive: false,
      name: '',
      color: '',
      clientID: '',
      room: null,
    }),
    [],
  );

  const key = collaborationKey(collaboration);
  const failure =
    unreadable && unreadable.room === room
      ? unreadable.error.message
      : error?.fatal
        ? error.message || `The room refused this connection (${error.code}).`
        : undefined;
  const user = room?.presence.getUser();
  const userId = user?.id;
  const userName = user?.name;
  const userColor = user?.color;
  useEffect(() => {
    onState({
      key,
      active: true,
      initialized,
      readOnly,
      error: failure,
      user:
        userId === undefined
          ? undefined
          : { id: userId, name: userName ?? '', color: userColor ?? '' },
    });
  }, [
    onState,
    key,
    initialized,
    readOnly,
    failure,
    userId,
    userName,
    userColor,
  ]);

  if (!room) {
    return null;
  }
  return (
    <>
      <CollaborationContext.Provider value={bound}>
        <LoroCollaborationPlugin
          room={room}
          shouldBootstrap={false}
          onInitialization={onInitialization}
          onError={onError}
        />
      </CollaborationContext.Provider>
      {header &&
        createPortal(
          <People
            room={room}
            synced={synced}
            readOnly={readOnly}
            offline={initialized && status !== 'connected'}
          />,
          header,
        )}
    </>
  );
}

export default EditorCollaboration;
