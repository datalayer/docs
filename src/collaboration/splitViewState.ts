/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The split view of a document's room: the same document open twice on one
 * page, side by side, each side with its own connection to the room, so one
 * signed-in person sees what two collaborators see of each other.
 *
 * The room's presence counts one person per user id, whatever their tabs,
 * and never lists the local person. The second connection is therefore
 * somebody else for the room: the same name, colour and avatar under an id
 * of its own. Each side then lists the other, and paints its caret and its
 * selection, through the path any two collaborators take.
 *
 * No CRDT is loaded here: what the page's header and its tests read.
 *
 * @module collaboration/splitViewState
 */

import type { DocRoomUser } from './room';

/** What follows the person's id in the id of their second connection. */
export const SPLIT_VIEW_ID_SUFFIX = '#split-view';

/** Who the second connection is in the room: the same person, told apart by its id alone. */
export const splitViewUser = (user: DocRoomUser): DocRoomUser => ({
  ...user,
  id: `${user.id}${SPLIT_VIEW_ID_SUFFIX}`,
});

/**
 * What the page offers of the split view: no toggle (`hidden`: nobody is
 * signed in, or no document is open), a toggle that cannot be switched
 * (`unavailable`: the open document is in no room) or one that can
 * (`available`). A room is the server's, for a document it keeps, or the
 * document's own on its space's service, for a document of a space: both
 * are offered alike.
 */
export type SplitViewOffer = 'hidden' | 'unavailable' | 'available';

export const splitViewOffer = (page: {
  /** Somebody is signed in. */
  signedIn: boolean;
  /** A document is open. */
  open: boolean;
  /** The open document is in a room: the server's, or its space's. */
  room: boolean;
}): SplitViewOffer =>
  !page.signedIn || !page.open
    ? 'hidden'
    : page.room
      ? 'available'
      : 'unavailable';

/** Whether the view is split: asked for, and offered now. */
export const isSplitView = (wanted: boolean, offer: SplitViewOffer): boolean =>
  wanted && offer === 'available';
