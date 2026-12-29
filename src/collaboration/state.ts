/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What the plug-ins of an editor read about its collaboration: whether the
 * document is a room, who the local person is in it, and whether they may
 * only read. Provided by the editor; a document edited alone has the
 * default.
 *
 * Kept apart from the room's own code so that a plug-in asking (the
 * comments, for the name a comment is signed with) loads no CRDT.
 *
 * @module collaboration/state
 */

import { createContext, useContext } from 'react';
import type { DocRoomUser } from './room';

export type EditorCollaborationState = {
  /** The document is a room. */
  active: boolean;
  /** The room sent the document: the editor holds it. */
  initialized: boolean;
  /** The room is view only: the editor takes no input. */
  readOnly: boolean;
  /** The local person, as the room's presence has them. */
  user?: DocRoomUser;
  /**
   * Why the room cannot be used, when it stopped for good: refused, or
   * holding blocks this editor cannot read. Shown in place of the editor.
   */
  error?: string;
};

export const NO_COLLABORATION: EditorCollaborationState = {
  active: false,
  initialized: false,
  readOnly: false,
};

export const EditorCollaborationContext =
  createContext<EditorCollaborationState>(NO_COLLABORATION);

export const useEditorCollaboration = (): EditorCollaborationState =>
  useContext(EditorCollaborationContext);

/**
 * Whether the people of the room list the local person too, first: on in a
 * split view, where each side shows both connections of the one person.
 * Elsewhere the list is of the others only.
 */
export const CollaborationSelfContext = createContext(false);
