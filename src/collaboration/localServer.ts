/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Collaboration with `datalayer docs server`: its door, who the reader is,
 * and its links.
 *
 * The server answers the door in the shape the Datalayer cloud does, so what
 * opens a room from here on is the same code. What is the local server's own
 * is who the reader is (the OS user, or a name said in the address with
 * `?as=`: the server has no accounts) and its links: a token in the address
 * (`?share=`) that opens one document's room, to view it or to change it.
 *
 * @module collaboration/localServer
 */

import { fetchDocRoomDoor, type DocRoomDoor, type DocRoomUser } from './room';

/** What a link to a document gives. */
export type DocLinkAccess = 'view' | 'update';

/** The links of a document, for a host that can make them. */
export type DocLinks = {
  /** A new link; its address is said this once. */
  create: (id: string, access: DocLinkAccess) => Promise<{ url: string }>;
  /** Take every link of the document away; how many there were. */
  revokeAll: (id: string) => Promise<number>;
};

/** What a host gives the docs plugin for its documents to be rooms. */
export type DocsCollaboration = {
  /** The door of a document: where its room is, and what the reader may do in it. */
  door: (id: string) => Promise<DocRoomDoor>;
  /** Who the reader is in a room. */
  user: DocRoomUser;
  /** Its links, when the reader may make them. */
  links?: DocLinks;
};

/** The address arguments this page reads. */
export const SHARE_ARGUMENT = 'share';
export const NAME_ARGUMENT = 'as';

const refusal = async (response: Response, what: string): Promise<Error> => {
  let detail = '';
  try {
    detail = String((await response.json()).detail ?? '');
  } catch {
    // No sentence came with the refusal.
  }
  return new Error(detail || `${what} (${response.status}).`);
};

/**
 * The collaboration of a local server, asked once when the page starts:
 * `syncUrl` is the server's `sync_url` (`/sync`), `search` the page's
 * address arguments.
 */
export const localDocsCollaboration = async (
  backendUrl: string,
  syncUrl: string,
  search: string = window.location.search,
  origin: string = window.location.origin,
): Promise<DocsCollaboration> => {
  const base = `${backendUrl.replace(/\/+$/, '')}${syncUrl}`;
  const asked = new URLSearchParams(search);
  const share = asked.get(SHARE_ARGUMENT) ?? undefined;
  const query = new URLSearchParams();
  if (share) {
    query.set(SHARE_ARGUMENT, share);
  }
  const shareQuery = share ? `?${query.toString()}` : '';
  const name = asked.get(NAME_ARGUMENT);
  if (name) {
    query.set('name', name);
  }
  const said = query.toString();
  const answer = await fetch(`${base}/user${said ? `?${said}` : ''}`, {
    headers: { Accept: 'application/json' },
  });
  if (!answer.ok) {
    throw await refusal(answer, 'The server did not say who you are');
  }
  const who = (await answer.json()) as DocRoomUser & { owner?: boolean };
  if (
    typeof who.id !== 'string' ||
    typeof who.name !== 'string' ||
    typeof who.color !== 'string'
  ) {
    throw new Error('The server did not say who you are: {id, name, color}.');
  }
  const json = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  const links: DocLinks = {
    create: async (id, access) => {
      const made = await fetch(`${base}/shares/document/${id}`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ access }),
      });
      if (!made.ok) {
        throw await refusal(made, 'The link was not made');
      }
      const { path } = (await made.json()) as { path: string };
      return { url: `${origin}${path}` };
    },
    revokeAll: async id => {
      const listed = await fetch(`${base}/shares/document/${id}`, {
        headers: json,
      });
      if (!listed.ok) {
        throw await refusal(listed, 'The links were not read');
      }
      const shares = (await listed.json()) as Array<{ id: string }>;
      for (const each of shares) {
        const gone = await fetch(`${base}/shares/${each.id}`, {
          method: 'DELETE',
          headers: json,
        });
        if (!gone.ok && gone.status !== 404) {
          throw await refusal(gone, 'A link was not removed');
        }
      }
      return shares.length;
    },
  };
  return {
    door: id => fetchDocRoomDoor(`${base}/document/${id}${shareQuery}`),
    user: { id: who.id, name: who.name, color: who.color },
    // A link's holder makes no link.
    ...(who.owner ? { links } : {}),
  };
};
