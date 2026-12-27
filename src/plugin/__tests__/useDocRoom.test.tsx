/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The open document's room: its door is asked once per document opened,
 * never on a render; a refusal is said; a view room turns the page's writes
 * off; a late answer for a document the reader left is dropped.
 *
 * A document of a space is its room by its id in the space: its first
 * connection opens with what its door answered as it opened, its second
 * (the split view) asks the door itself, as the second connection.
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { DocsCollaboration } from '../../collaboration/localServer';
import type { DocRoomDoor } from '../../collaboration/room';
import { splitViewUser } from '../../collaboration/splitViewState';
import {
  configureDocsBackend,
  configureDocsCollaboration,
  configureDocsSpaces,
  docById,
  isViewOnlyDoc,
  openSpaceDoc,
  registerDocs,
  resetDocsState,
  starterContent,
  type DocEntry,
} from '../store';
import {
  useDocRoom,
  useDocRoomSource,
  type DocRoomState,
} from '../useDocRoom';

const USER = { id: 'local:ada', name: 'Ada', color: '#8250df' };
const door = (access: 'update' | 'view' = 'update'): DocRoomDoor => ({
  endpoint: 'ws://127.0.0.1:8798/sync/ws',
  kind: 'document',
  token: `token-${access}`,
  access,
});

let host: HTMLDivElement;
let root: Root;
let seen: Array<DocRoomState | undefined>;

function Probe({
  collaboration,
  id,
  revision = 0,
}: {
  collaboration?: DocsCollaboration;
  id?: string;
  revision?: number;
}) {
  seen.push(
    useDocRoom(collaboration, id, id ? `${id}@${revision}` : undefined),
  );
  return null;
}

beforeEach(() => {
  resetDocsState();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  seen = [];
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const show = (props: Parameters<typeof Probe>[0]) =>
  act(async () => {
    root.render(<Probe {...props} />);
  });
const last = () => seen[seen.length - 1];

describe('the room of the open document', () => {
  it('asks the door once, however often the view is drawn', async () => {
    const asked = jest.fn(async () => door());
    const collaboration = { door: asked, user: USER };
    await show({ collaboration, id: 't/one' });
    expect(last()?.options).toMatchObject({
      url: 'ws://127.0.0.1:8798/sync/ws',
      id: 't/one',
      user: USER,
      readOnly: false,
    });
    const options = last()?.options;
    await show({ collaboration, id: 't/one' });
    await show({ collaboration, id: 't/one' });
    expect(asked).toHaveBeenCalledTimes(1);
    expect(asked).toHaveBeenCalledWith('t/one');
    // The same options: the editor's room is not joined again.
    expect(last()?.options).toBe(options);
  });

  it('asks again for another document, and when a command replaced this one', async () => {
    const asked = jest.fn(async () => door());
    const collaboration = { door: asked, user: USER };
    await show({ collaboration, id: 't/one' });
    await show({ collaboration, id: 't/two' });
    expect(asked).toHaveBeenLastCalledWith('t/two');
    expect(last()?.options?.id).toBe('t/two');
    await show({ collaboration, id: 't/two', revision: 1 });
    expect(asked).toHaveBeenCalledTimes(3);
  });

  it('has nothing for a document that is no room', async () => {
    await show({ id: 't/one' });
    expect(last()).toBeUndefined();
  });

  it('says what the door refused', async () => {
    const collaboration = {
      door: async (): Promise<DocRoomDoor> => {
        throw new Error('This link does not open t/one.');
      },
      user: USER,
    };
    await show({ collaboration, id: 't/one' });
    expect(last()).toMatchObject({ error: 'This link does not open t/one.' });
    expect(last()?.options).toBeUndefined();
  });

  it('turns the writes of the page off for a view room', async () => {
    const collaboration = { door: async () => door('view'), user: USER };
    await show({ collaboration, id: 't/one' });
    expect(last()?.options?.readOnly).toBe(true);
    expect(isViewOnlyDoc('t/one')).toBe(true);
  });

  it('drops an answer that comes after the reader left the document', async () => {
    let answer: (value: DocRoomDoor) => void = () => undefined;
    const slow = new Promise<DocRoomDoor>(resolve => {
      answer = resolve;
    });
    const collaboration = {
      door: (id: string) => (id === 't/one' ? slow : Promise.resolve(door())),
      user: USER,
    };
    await show({ collaboration, id: 't/one' });
    expect(last()).toBeUndefined();
    await show({ collaboration, id: 't/two' });
    await act(async () => answer(door('view')));
    expect(last()?.options?.id).toBe('t/two');
    expect(isViewOnlyDoc('t/one')).toBe(false);
  });
});

describe('where the room of a document is asked for', () => {
  let rooms: Array<DocRoomState | undefined>;
  let errors: Array<string | undefined>;

  function Pane({ entry, second }: { entry?: DocEntry; second?: boolean }) {
    const key = entry ? `${entry.collection}/${entry.slug}@0` : undefined;
    const source = useDocRoomSource(
      entry,
      key,
      second ? splitViewUser : undefined,
      !second,
    );
    const id = entry ? `${entry.collection}/${entry.slug}` : undefined;
    rooms.push(useDocRoom(source.source, id, key, source.room ?? id));
    errors.push(source.error);
    return null;
  }
  const draw = (props: Parameters<typeof Pane>[0]) =>
    act(async () => {
      root.render(<Pane {...props} />);
    });
  const lastRoom = () => rooms[rooms.length - 1];

  beforeEach(() => {
    rooms = [];
    errors = [];
  });

  const spaceDoor = (access: 'update' | 'view' = 'update'): DocRoomDoor => ({
    endpoint: 'wss://core.example.org/api/spacer/v1/sync/ws',
    kind: 'document',
    token: `space-${access}`,
    access,
  });
  const openFromSpace = async (asked: () => Promise<DocRoomDoor>) => {
    configureDocsSpaces({ source: 'datalayer', door: asked, user: () => USER });
    await openSpaceDoc({
      id: '01JDOC',
      type: 'document',
      name: 'Design notes',
      location: { id: 's1', name: 'Product team' },
      source: 'datalayer',
      content: { read: async () => starterContent('Design notes') },
    });
    return docById('space/01jdoc')!;
  };

  it('is the backend for a document it keeps', async () => {
    const asked = jest.fn(async () => door());
    configureDocsBackend('http://127.0.0.1:8798');
    configureDocsCollaboration({ door: asked, user: USER });
    registerDocs(
      [{ collection: 't', slug: 'one', title: 'One', content: starterContent('One') }],
      'backend',
    );
    await draw({ entry: docById('t/one') });
    expect(asked).toHaveBeenCalledWith('t/one');
    expect(lastRoom()?.options).toMatchObject({ id: 't/one', user: USER });
  });

  it('is the space for a document of a space: one door call for the first connection, in the room of its id there', async () => {
    const asked = jest.fn(async () => spaceDoor());
    const entry = await openFromSpace(asked);
    expect(asked).toHaveBeenCalledTimes(1);
    await draw({ entry });
    await draw({ entry });
    // The first connection opened with what the door answered as the document opened.
    expect(asked).toHaveBeenCalledTimes(1);
    expect(lastRoom()?.options).toMatchObject({
      url: 'wss://core.example.org/api/spacer/v1/sync/ws',
      id: '01JDOC',
      user: USER,
      readOnly: false,
    });
    expect(await (lastRoom()!.options!.token as () => Promise<string>)()).toBe('space-update');
    // A reconnection asks the door again, for a token that is still good.
    expect(await (lastRoom()!.options!.token as () => Promise<string>)()).toBe('space-update');
    expect(asked).toHaveBeenCalledTimes(2);
    expect(asked).toHaveBeenLastCalledWith('01JDOC');
  });

  it('asks the door once more for the second side, as the second connection of the same person', async () => {
    const asked = jest.fn(async () => spaceDoor('view'));
    const entry = await openFromSpace(asked);
    await draw({ entry, second: true });
    expect(asked).toHaveBeenCalledTimes(2);
    expect(lastRoom()?.options).toMatchObject({
      id: '01JDOC',
      user: { ...USER, id: `${USER.id}#split-view` },
      // Who may only view reads on both sides.
      readOnly: true,
    });
    expect(isViewOnlyDoc('space/01jdoc')).toBe(true);
  });

  it('says a door that refuses the second side, and joins nothing', async () => {
    let calls = 0;
    const entry = await openFromSpace(async () => {
      calls += 1;
      if (calls > 1) {
        throw new Error('This document is not shared with you.');
      }
      return spaceDoor();
    });
    await draw({ entry, second: true });
    expect(lastRoom()).toMatchObject({
      error: 'This document is not shared with you.',
    });
    expect(lastRoom()?.options).toBeUndefined();
  });

  it('says so when nobody is signed in any more, and asks no door', async () => {
    const asked = jest.fn(async () => spaceDoor());
    const entry = await openFromSpace(asked);
    configureDocsSpaces({
      source: 'datalayer',
      door: asked,
      user: () => undefined,
    });
    await draw({ entry });
    expect(errors[errors.length - 1]).toMatch(/Sign in to Datalayer/);
    expect(lastRoom()).toBeUndefined();
    expect(asked).toHaveBeenCalledTimes(1);
  });
});
