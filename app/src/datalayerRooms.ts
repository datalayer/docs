/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The rooms of the documents of the reader's Datalayer spaces, from the
 * session the spaces plugin and the agent sign in with (`@datalayer/core`'s
 * IAM state): its token asks Spacer's door, its configuration says where
 * Spacer is, and its user is who the reader is in a room, under the colour
 * every Datalayer editor gives them (`collaboratorColor`, made from their
 * uid).
 *
 * Nothing is asked here: the stores are read when a document of a space is
 * opened, and not before.
 */

import { coreStore, iamStore } from '@datalayer/core/lib/state';
import { collaboratorColor } from '@datalayer/primer-addons';
import {
  datalayerDocsCollaboration,
  type DocRoomUser,
  type SpaceDocsCollaboration,
} from '../../src/collaboration';

/** Who is signed in to Datalayer, as a room knows them; none when nobody is. */
export const datalayerRoomUser = (): DocRoomUser | undefined => {
  const { token, user } = iamStore.getState();
  const id = user?.uid ?? user?.id;
  if (!token || !user || !id) {
    return undefined;
  }
  return {
    id,
    name: user.displayName || user.handle || 'Someone',
    color: collaboratorColor(id),
    ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
  };
};

/** The rooms of the documents of the Datalayer spaces. */
export const DATALAYER_DOC_ROOMS: SpaceDocsCollaboration =
  datalayerDocsCollaboration({
    spacerUrl: () => coreStore.getState().configuration?.spacerUrl,
    token: () => iamStore.getState().token,
    user: datalayerRoomUser,
    // A session Spacer no longer knows is ended here too: every part of the
    // page that signs in asks again.
    signedOut: () => iamStore.getState().logout(),
  });
