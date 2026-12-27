/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A document of the reader's spaces, opened here through the reactor's
 * `ArtifactOpeners` point: it joins the catalog under its space, its saves go
 * back to the space and not to the documents server, and removing it leaves
 * the space alone.
 *
 * Given the rooms of the spaces, it is edited in its room instead: the door
 * is asked once as it opens, a refusal opens nothing, nothing is ever
 * written back to the space, and a command replaces it through its editor.
 */

import {
  artifactOpeners,
  buildReactorFromPlugins,
  openArtifact,
  resolveArtifactOpener,
  type OpenArtifactRequest,
} from '@datalayer/reactor';
import { DocsPlugin } from '..';
import { DocRoomRefusal, type DocRoomDoor } from '../../collaboration/room';
import type { SpaceDocsCollaboration } from '../../collaboration/spaceRooms';
import { splitViewOffer } from '../../collaboration/splitViewState';
import { setOpenDocEditor } from '../openEditor';
import {
  configureDocsBackend,
  configureDocsSpaces,
  docById,
  getDocsState,
  isBackendRoomDoc,
  isRoomDoc,
  isSpaceRoomDoc,
  isViewOnlyDoc,
  mirrorDoc,
  openSpaceDoc,
  readableContent,
  removeDoc,
  replaceDoc,
  resetDocsState,
  starterContent,
  takeSpaceDocDoor,
} from '../store';

const CONTENT = starterContent('Design notes');

const request = (
  write?: (content: unknown) => Promise<void>,
  content: unknown = CONTENT,
): OpenArtifactRequest => ({
  id: '01JDOC',
  type: 'document',
  name: 'Design notes',
  location: { id: 's1', name: 'Product team' },
  source: 'datalayer',
  content: { read: async () => content, write },
});

const fetchMock = jest.fn();

beforeEach(() => {
  resetDocsState();
  fetchMock.mockReset();
  (globalThis as { fetch?: unknown }).fetch = fetchMock;
});

describe('openSpaceDoc', () => {
  it('adds the document under its space and opens it', async () => {
    const entry = await openSpaceDoc(request(async () => undefined));
    expect(entry).toMatchObject({
      collection: 'space',
      slug: '01jdoc',
      title: 'Design notes',
      source: 'space',
      space: { id: 's1', name: 'Product team', artifact: '01JDOC', saves: true },
    });
    expect(getDocsState().selected).toBe('space/01jdoc');
  });

  it('refuses what is not an editor state', async () => {
    await expect(openSpaceDoc(request(undefined, { cells: [] }))).rejects.toThrow(
      /not a Lexical editor state/,
    );
  });

  it('saves to the space, never to the documents server', async () => {
    configureDocsBackend('http://localhost:8800');
    const write = jest.fn(async () => undefined);
    await openSpaceDoc(request(write));
    const changed = starterContent('Changed');
    await replaceDoc('space/01jdoc', { content: changed });
    expect(write).toHaveBeenCalledWith(changed);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(docById('space/01jdoc')?.content).toBe(changed);
    // The same content again is no change for the space.
    await replaceDoc('space/01jdoc', { content: JSON.parse(JSON.stringify(changed)) });
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('rejects a save the space refused, and keeps a copy in memory', async () => {
    await openSpaceDoc(request(async () => Promise.reject(new Error('Forbidden'))));
    await expect(
      replaceDoc('space/01jdoc', { content: starterContent('x') }),
    ).rejects.toThrow('Forbidden');

    await openSpaceDoc(request(undefined));
    expect(docById('space/01jdoc')?.space?.saves).toBe(false);
    const copy = starterContent('copy');
    await replaceDoc('space/01jdoc', { content: copy });
    expect(docById('space/01jdoc')?.content).toBe(copy);
  });

  it('leaves the space alone when removed from the list', async () => {
    configureDocsBackend('http://localhost:8800');
    await openSpaceDoc(request(async () => undefined));
    expect(await removeDoc('space/01jdoc')).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('a document of a space in its room', () => {
  const USER = { id: 'u-ada', name: 'Ada Lovelace', color: '#8250df' };
  const door = (access: 'update' | 'view' = 'update'): DocRoomDoor => ({
    endpoint: 'wss://core.example.org/api/spacer/v1/sync/ws',
    kind: 'document',
    token: `room-${access}`,
    access,
  });
  const rooms = (
    asked: SpaceDocsCollaboration['door'],
  ): SpaceDocsCollaboration => ({
    source: 'datalayer',
    door: asked,
    user: () => USER,
  });

  it('asks its door once as it opens, beside the read, and is a room from then on', async () => {
    const asked = jest.fn(async () => door());
    configureDocsSpaces(rooms(asked));
    const write = jest.fn(async () => undefined);
    const entry = await openSpaceDoc(request(write));
    expect(asked).toHaveBeenCalledTimes(1);
    expect(asked).toHaveBeenCalledWith('01JDOC');
    expect(entry).toMatchObject({
      source: 'space',
      content: CONTENT,
      space: { artifact: '01JDOC', saves: false, room: true, arrived: true },
    });
    const kept = docById('space/01jdoc')!;
    expect(isSpaceRoomDoc(kept)).toBe(true);
    expect(isRoomDoc(kept)).toBe(true);
    // No link of the local server is made for it: its sharing is its space's.
    expect(isBackendRoomDoc(kept)).toBe(false);
    expect(isViewOnlyDoc('space/01jdoc')).toBe(false);
    // Signed in, the split view is offered on it; signed out, it is not.
    expect(
      splitViewOffer({ signedIn: true, open: true, room: isRoomDoc(kept) }),
    ).toBe('available');
    expect(
      splitViewOffer({ signedIn: false, open: true, room: isRoomDoc(kept) }),
    ).toBe('hidden');
    // What the door answered opens the first connection, once.
    expect(takeSpaceDocDoor('space/01jdoc')).toEqual(door());
    expect(takeSpaceDocDoor('space/01jdoc')).toBeUndefined();
    expect(write).not.toHaveBeenCalled();
  });

  it('opens nothing when the door refuses: no copy is edited instead', async () => {
    configureDocsSpaces(
      rooms(async () => {
        throw new DocRoomRefusal('This document is not shared with you.', 403);
      }),
    );
    await expect(openSpaceDoc(request(async () => undefined))).rejects.toThrow(
      'This document is not shared with you.',
    );
    expect(docById('space/01jdoc')).toBeUndefined();
    expect(getDocsState().selected).toBeUndefined();
    expect(takeSpaceDocDoor('space/01jdoc')).toBeUndefined();
  });

  it('opens to view only what the person may only view, whether or not the space lets them read it', async () => {
    configureDocsSpaces(rooms(async () => door('view')));
    const unreadable = request(undefined);
    unreadable.content.read = async () => {
      throw new Error('Not authorized to execute this document session.');
    };
    const entry = await openSpaceDoc(unreadable);
    expect(entry.space).toMatchObject({ room: true, arrived: false });
    expect(isViewOnlyDoc('space/01jdoc')).toBe(true);
    // The empty copy held meanwhile is not read as the document.
    expect(() => readableContent(docById('space/01jdoc')!)).toThrow(
      /still arriving from its room/,
    );
    // The room sends it: the catalog follows.
    mirrorDoc('space/01jdoc', CONTENT);
    expect(readableContent(docById('space/01jdoc')!)).toBe(CONTENT);
    await expect(
      replaceDoc('space/01jdoc', { content: starterContent('x') }),
    ).rejects.toThrow(/open to view only/);
  });

  it('never writes to the space: a command replaces it through its editor', async () => {
    configureDocsBackend('http://localhost:8800');
    configureDocsSpaces(rooms(async () => door()));
    const write = jest.fn(async () => undefined);
    await openSpaceDoc(request(write));
    const changed = starterContent('Changed');
    // No editor shows it: nothing takes the change, and it is said.
    await expect(
      replaceDoc('space/01jdoc', { content: changed }),
    ).rejects.toThrow(/edited in its room/);
    const replaced: unknown[] = [];
    const left = setOpenDocEditor({
      id: 'space/01jdoc',
      content: () => undefined,
      block: () => undefined,
      replace: content => {
        replaced.push(content);
      },
    });
    const revision = docById('space/01jdoc')?.revision;
    await replaceDoc('space/01jdoc', { content: changed });
    expect(replaced).toEqual([changed]);
    expect(docById('space/01jdoc')?.content).toBe(changed);
    // Its editor made the change: it is not started again.
    expect(docById('space/01jdoc')?.revision).toBe(revision);
    // An editor that refuses (not drawn yet, a block it does not know) is said.
    left();
    setOpenDocEditor({
      id: 'space/01jdoc',
      content: () => undefined,
      block: () => undefined,
      replace: () => {
        throw new Error('The document is not on screen yet.');
      },
    });
    await expect(
      replaceDoc('space/01jdoc', { content: starterContent('Again') }),
    ).rejects.toThrow('The document is not on screen yet.');
    expect(docById('space/01jdoc')?.content).toBe(changed);
    expect(write).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is a copy saved back, as before, for a source the plugin has no rooms of', async () => {
    const asked = jest.fn(async () => door());
    configureDocsSpaces({ ...rooms(asked), source: 'elsewhere' });
    const write = jest.fn(async () => undefined);
    const entry = await openSpaceDoc(request(write));
    expect(asked).not.toHaveBeenCalled();
    expect(entry.space).toMatchObject({ saves: true });
    expect(isRoomDoc(docById('space/01jdoc')!)).toBe(false);
    const changed = starterContent('Changed');
    await replaceDoc('space/01jdoc', { content: changed });
    expect(write).toHaveBeenCalledWith(changed);
  });
});

describe('the docs plugin as an opener', () => {
  it('opens document artifacts and nothing else', async () => {
    const reactor = buildReactorFromPlugins([DocsPlugin]);
    reactor.start();
    await reactor.whenReady();
    expect(
      resolveArtifactOpener(artifactOpeners(reactor), { type: 'deck' }).ok,
    ).toBe(false);
    await expect(
      openArtifact(reactor, request(async () => undefined)),
    ).resolves.toEqual({ plugin: '@datalayer/docs', opener: 'docs' });
    expect(getDocsState().selected).toBe('space/01jdoc');
  });
});
