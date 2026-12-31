/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The room of the open document, from its door.
 *
 * The door is asked once per document opened, and once more when the
 * document is replaced by a command (its editor starts again, under another
 * key); never on a render. An answer that comes back after the reader moved
 * to another document is dropped. A refusal is kept as what it said.
 *
 * Which door: the backend's for a document the backend keeps, the space's
 * for a document of a space in its room (`useDocRoomSource`). The first
 * connection of a space's document is opened with what its door answered
 * when the document opened: the door is not asked twice for it.
 *
 * @module plugin/useDocRoom
 */

import { useEffect, useMemo, useState } from 'react';
import {
  doorRoomOptions,
  type DocRoomDoor,
  type DocRoomOptions,
  type DocRoomUser,
} from '../collaboration/room';
import {
  docId,
  isBackendRoomDoc,
  isSpaceRoomDoc,
  setDocViewOnly,
  takeSpaceDocDoor,
  useDocsState,
  type DocEntry,
} from './store';

/** What opens the room of one document: its door, and who joins. */
export type DocRoomSource = {
  /** The door of a room, by the room's id. */
  door: (room: string) => Promise<DocRoomDoor>;
  /** Who the connection is in the room. */
  user: DocRoomUser;
};

/** Where the room of the open document is asked for. */
export type OpenDocRoomSource = {
  /** What opens its room; none for a document that is no room, or whose room nobody can join. */
  source?: DocRoomSource;
  /** The room's id, when it is not the document's: a space's document is its room by its id there. */
  room?: string;
  /** Why its room cannot be joined, when it is one. */
  error?: string;
};

const NO_ROOM: OpenDocRoomSource = {};

/**
 * What opens the room of a document, for one of its connections.
 *
 * @param entry The open document, or none.
 * @param key What its editors are keyed by.
 * @param as Who this connection is, from who the person is: the second side
 * of a split view is somebody else in the room. Keep it stable.
 * @param first Whether this is the connection the document opened with:
 * a space's document hands it what its door answered then.
 */
export const useDocRoomSource = (
  entry: DocEntry | undefined,
  key: string | undefined,
  as?: (user: DocRoomUser) => DocRoomUser,
  first = false,
): OpenDocRoomSource => {
  const { collaboration, spaces } = useDocsState();
  const backend = entry ? isBackendRoomDoc(entry) : false;
  const artifact =
    entry && isSpaceRoomDoc(entry) ? entry.space?.artifact : undefined;
  const id = entry ? docId(entry) : undefined;
  return useMemo<OpenDocRoomSource>(() => {
    if (backend && collaboration) {
      return {
        source: {
          door: collaboration.door,
          user: as ? as(collaboration.user) : collaboration.user,
        },
      };
    }
    if (!artifact || !id) {
      return NO_ROOM;
    }
    // Who is signed in, read once per document opened.
    const user = spaces?.user();
    if (!spaces || !user) {
      return {
        error:
          'Sign in to Datalayer to edit this document: it is edited in its room, with whoever else has it open.',
      };
    }
    return {
      room: artifact,
      source: {
        user: as ? as(user) : user,
        door: async room => {
          const kept = first ? takeSpaceDocDoor(id) : undefined;
          return kept ?? spaces.door(room);
        },
      },
    };
    // `key`: asked again, as who is signed in then, when the document is opened again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, collaboration, spaces, artifact, id, key, as, first]);
};

export type DocRoomState = {
  /** The room's options, once the door answered. */
  options?: DocRoomOptions;
  /** What the door said when it refused. */
  error?: string;
};

/**
 * @param collaboration What opens rooms; without it there is none.
 * @param id The document, or none open.
 * @param key What the editor is keyed by: the document and how many times it was replaced.
 * @param room The room's id, when it is not the document's.
 * @returns Nothing while the door is asked (and for a document that is no room).
 */
export const useDocRoom = (
  collaboration: DocRoomSource | undefined,
  id: string | undefined,
  key: string | undefined,
  room: string | undefined = id,
): DocRoomState | undefined => {
  const [opened, setRoom] = useState<DocRoomState & { key: string }>();
  useEffect(() => {
    if (!collaboration || !id || !key || !room) {
      return;
    }
    let current = true;
    doorRoomOptions(
      () => collaboration.door(room),
      room,
      collaboration.user,
    ).then(
      options => {
        if (current) {
          // A view room: the header's commands that write are off too.
          setDocViewOnly(id, options.readOnly === true);
          setRoom({ key, options });
        }
      },
      (error: unknown) => {
        if (current) {
          setRoom({
            key,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [collaboration, id, key, room]);
  return collaboration && key && opened?.key === key ? opened : undefined;
};
