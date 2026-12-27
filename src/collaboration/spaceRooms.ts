/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The rooms of the documents of a space: what a host gives the docs plugin
 * for a document opened from the reader's spaces to be edited in its room,
 * and the Datalayer one.
 *
 * A document of a Datalayer space has a `document` room on Spacer, behind
 * the door the Datalayer editors ask:
 * `GET <spacer>/api/spacer/v1/sync/document/<document uid>` as the person
 * signed in, answered `{endpoint, kind, token, access}`: the shape every
 * door answers, read by the code that reads a local server's
 * (`fetchDocRoomDoor`). Somebody the document is shared with to view joins
 * read-only; somebody who may update it joins as an editor; anybody else is
 * refused, said.
 *
 * What it costs: nothing until a document of a space is opened; then one
 * call per connection (and one more by the room at each reconnection).
 *
 * No CRDT is loaded here.
 *
 * @module collaboration/spaceRooms
 */

import {
  DocRoomRefusal,
  fetchDocRoomDoor,
  type DocRoomDoor,
  type DocRoomUser,
} from './room';

/** What a host gives the docs plugin for the documents of a space to be rooms. */
export type SpaceDocsCollaboration = {
  /** Whose artifacts these rooms are: the `source` of an artifact handed to the opener. */
  source: string;
  /** The door of a document's room, by the document's id in its space. */
  door: (artifact: string) => Promise<DocRoomDoor>;
  /** Who the person signed in is in a room, read when a document opens; none: nobody is. */
  user: () => DocRoomUser | undefined;
};

/** The source of the Datalayer spaces, as the spaces plugin names it. */
export const DATALAYER_SOURCE = 'datalayer';

/** The Datalayer session a host reads its rooms with, each read when a door is asked. */
export type DatalayerRoomsSession = {
  /** Spacer's origin. */
  spacerUrl: () => string | undefined;
  /** The token of the person signed in. */
  token: () => string | undefined;
  /** Who they are in a room. */
  user: () => DocRoomUser | undefined;
  /** Told when Spacer says the session has ended (401). */
  signedOut?: () => void;
};

/** The door of a document's room on Spacer. */
export const datalayerDocRoomDoorUrl = (
  spacerUrl: string,
  artifact: string,
): string =>
  `${spacerUrl.replace(/\/+$/, '')}/api/spacer/v1/sync/document/${encodeURIComponent(artifact)}`;

/** What a refusal of Spacer's door means, in a sentence. */
const refusalOf = (refusal: DocRoomRefusal): DocRoomRefusal => {
  switch (refusal.status) {
    case 401:
      return new DocRoomRefusal(
        'Your Datalayer session has ended: sign in again to open this document.',
        401,
      );
    case 403:
      return new DocRoomRefusal(
        'This document is not shared with you: its room is open to who may view or update it.',
        403,
      );
    case 404:
      return new DocRoomRefusal(
        'This document is no longer in its space, or has no room to be edited in.',
        404,
      );
    default:
      return new DocRoomRefusal(
        `The room of this document was refused (${refusal.status}): ${refusal.message}`,
        refusal.status,
      );
  }
};

/**
 * The rooms of the documents of the Datalayer spaces, for the person the
 * session says is signed in. A door that refuses rejects with a
 * {@link DocRoomRefusal} saying why; one that cannot be reached says so.
 */
export const datalayerDocsCollaboration = (
  session: DatalayerRoomsSession,
): SpaceDocsCollaboration => ({
  source: DATALAYER_SOURCE,
  user: session.user,
  door: async artifact => {
    const token = session.token()?.trim();
    if (!token) {
      throw new DocRoomRefusal(
        'Sign in to Datalayer to open this document in its room.',
        401,
      );
    }
    const spacerUrl = session.spacerUrl()?.trim();
    if (!spacerUrl) {
      throw new Error(
        'This page was given no address for the Datalayer spaces: the room of this document cannot be found.',
      );
    }
    try {
      return await fetchDocRoomDoor(
        datalayerDocRoomDoorUrl(spacerUrl, artifact),
        { headers: { Authorization: `Bearer ${token}` } },
      );
    } catch (error) {
      if (error instanceof DocRoomRefusal) {
        if (error.status === 401) {
          session.signedOut?.();
        }
        throw refusalOf(error);
      }
      if (error instanceof TypeError) {
        // `fetch` rejects with a TypeError when nothing answered.
        throw new Error(
          `The room of this document cannot be reached: ${error.message}`,
        );
      }
      throw error;
    }
  },
});
