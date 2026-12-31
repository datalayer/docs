/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What the editor's `collaboration` prop is, and how a host gets it from a
 * door.
 *
 * A collaborative document is a `document` room of `@datalayer/loro-sync`.
 * The editor takes a room the host joined, or what to join, and nothing for
 * a document edited alone. A door says where the room is and what the
 * caller may do in it: the Datalayer cloud has one, `datalayer docs server`
 * has the same.
 *
 * Types only are taken from `@datalayer/loro-sync` here: importing this
 * module loads no CRDT. The code that joins a room is loaded with the
 * editor's collaboration, on first use.
 *
 * @module collaboration/room
 */

import type { JoinRoomOptions, PresenceUser, Room } from '@datalayer/loro-sync';

/** A document room. */
export type DocRoom = Room<'document'>;

/** What to join: `joinRoom` options, the kind being `document`. */
export type DocRoomOptions = Omit<JoinRoomOptions<'document'>, 'kind'>;

/**
 * The editor's collaboration: a room the host joined (and closes), or the
 * options of one the editor joins when it mounts and leaves when it
 * unmounts.
 */
export type DocCollaboration = DocRoom | DocRoomOptions;

/** Whether a collaboration is a room already joined. */
export const isDocRoom = (
  collaboration: DocCollaboration | null | undefined,
): collaboration is DocRoom =>
  !!collaboration &&
  typeof (collaboration as DocRoom).whenSynced === 'function' &&
  typeof (collaboration as DocRoom).on === 'function';

/**
 * What tells one collaboration from another: the room itself, or the address
 * and the document of the one to join. Options made again on every render
 * are the same collaboration while these stay the same.
 */
export const collaborationKey = (
  collaboration: DocCollaboration | null | undefined,
): unknown =>
  !collaboration
    ? undefined
    : isDocRoom(collaboration)
      ? collaboration
      : `${collaboration.url}\n${collaboration.id}`;

/** Who somebody is in a room. */
export type DocRoomUser = PresenceUser;

/**
 * What a door answers: the server's base address (the room is at
 * `<endpoint>/<kind>/<id>?token=<token>`; a websocket address, or a path
 * on the door's own host), the kind, a token for the
 * websocket and what it allows.
 */
export type DocRoomDoor = {
  endpoint: string;
  kind: string;
  token: string;
  access: 'update' | 'view';
};

/**
 * Where a door's endpoint is: itself when it is a websocket address, else
 * the path it names on the door's own host (`http` answers `ws`, `https`
 * answers `wss`).
 */
const roomEndpoint = (endpoint: unknown, doorUrl?: string): string | undefined => {
  if (typeof endpoint !== 'string' || !endpoint) {
    return undefined;
  }
  if (/^wss?:\/\//.test(endpoint)) {
    return endpoint;
  }
  if (!endpoint.startsWith('/') || endpoint.startsWith('//') || !doorUrl) {
    return undefined;
  }
  const base =
    typeof window === 'undefined' ? undefined : window.location.href;
  const origin = new URL(doorUrl, base);
  if (origin.protocol !== 'http:' && origin.protocol !== 'https:') {
    return undefined;
  }
  const scheme = origin.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${origin.host}${endpoint}`;
};

/**
 * A door's answer, checked: anything else is refused, said. `doorUrl` is
 * where the door was asked, for an endpoint given as a path.
 */
export const readDocRoomDoor = (
  value: unknown,
  doorUrl?: string,
): DocRoomDoor => {
  const door = value as Partial<DocRoomDoor> | null;
  const endpoint = roomEndpoint(door?.endpoint, doorUrl);
  if (
    !door ||
    typeof door !== 'object' ||
    !endpoint ||
    typeof door.token !== 'string' ||
    !door.token ||
    (door.access !== 'update' && door.access !== 'view')
  ) {
    throw new Error(
      'The door did not answer {endpoint, kind, token, access} for a room.',
    );
  }
  if (door.kind !== 'document') {
    throw new Error(`The door opens a ${door.kind}, not a document.`);
  }
  return {
    endpoint,
    kind: door.kind,
    token: door.token,
    access: door.access,
  };
};

/**
 * The room options of a document, from its door.
 *
 * The door is asked once here, for where the room is. The token of that
 * answer opens the first connection; each reconnection asks the door again,
 * for a token that is still good. Nothing else calls the door: not a
 * render, not a keystroke.
 */
export const doorRoomOptions = async (
  door: () => Promise<DocRoomDoor>,
  id: string,
  user: DocRoomUser,
): Promise<DocRoomOptions> => {
  let first: DocRoomDoor | undefined = await door();
  const { endpoint, access } = first;
  return {
    url: endpoint,
    id,
    user,
    readOnly: access === 'view',
    token: async () => {
      const answer = first ?? (await door());
      first = undefined;
      return answer.token;
    },
  };
};

/**
 * A door that answered an error: what it said, and its HTTP status, for a
 * host that words each refusal itself (not shared, signed out, gone).
 */
export class DocRoomRefusal extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'DocRoomRefusal';
    this.status = status;
  }
}

/**
 * A door over HTTP: `GET <url>` answers `{endpoint, kind, token, access}`.
 * `init` carries what the server asks of the caller (an `Authorization`
 * header in the cloud; nothing, or a link's token, on a local server).
 * An error status rejects with a {@link DocRoomRefusal}.
 */
export const fetchDocRoomDoor = async (
  url: string,
  init?: RequestInit,
): Promise<DocRoomDoor> => {
  const response = await fetch(url, {
    ...init,
    headers: { Accept: 'application/json', ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    let detail = '';
    try {
      const said = (await response.json()) as {
        detail?: unknown;
        message?: unknown;
      };
      detail = String(said.detail ?? said.message ?? '');
    } catch {
      // No sentence came with the refusal.
    }
    throw new DocRoomRefusal(
      detail || `The document's room was refused (${response.status}).`,
      response.status,
    );
  }
  return readDocRoomDoor(await response.json(), url);
};
