/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The editor's collaboration: one room for the binding and for the list of
 * people, joined from options or taken from the host; the others drawn in
 * the editor's header; a view room said; the room's state told to the
 * editor.
 *
 * The room is a fake: `@datalayer/loro-sync` is the contract, its CRDT is
 * not what is tested here.
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

type Listener = () => void;

/** A room as the hooks and the plug-in see it. */
const fakeRoom = (
  user = { id: 'u-ada', name: 'Ada Lovelace', color: '#8250df' },
) => {
  const listeners = new Set<Listener>();
  let peers: any[] = [];
  let local: any = null;
  return {
    whenSynced: async () => undefined,
    on: () => () => undefined,
    presence: {
      getUser: () => user,
      local: () => local,
      peers: () => peers,
      subscribe: (listener: Listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    setPeers(next: any[]) {
      peers = next;
      listeners.forEach(listener => listener());
    },
    /** The local person moved: presence tells it, with a new list as the real one does. */
    setLocal(next: any) {
      local = next;
      peers = [...peers];
      listeners.forEach(listener => listener());
    },
  };
};

const sync = {
  joins: [] as any[],
  joined: fakeRoom(),
  state: {
    status: 'connected',
    synced: true,
    readOnly: false,
    error: null as any,
  },
  plugin: [] as any[],
  /** What each binding read as its collaboration context. */
  bound: [] as any[],
};

jest.mock('@datalayer/loro-sync/react', () => {
  const react = jest.requireActual('react');
  return {
    __esModule: true,
    useRoom: (options: any) => {
      // Joined once per address and document, as the real hook does.
      const key = options
        ? `${options.url}\n${options.kind}\n${options.id}`
        : null;
      react.useMemo(() => {
        if (key) {
          sync.joins.push(options);
        }
      }, [key]);
      return options
        ? { room: sync.joined, ...sync.state }
        : {
            room: null,
            status: 'disconnected',
            synced: false,
            readOnly: false,
            error: null,
          };
    },
    useRoomState: (room: any) =>
      room
        ? sync.state
        : {
            status: 'disconnected',
            synced: false,
            readOnly: false,
            error: null,
          },
    useCollaborators: (room: any) =>
      react.useSyncExternalStore(room.presence.subscribe, room.presence.peers),
  };
});
jest.mock('@datalayer/loro-sync/lexical', () => {
  const react = jest.requireActual('react');
  const CollaborationContext = react.createContext({ shared: true });
  return {
    __esModule: true,
    CollaborationContext,
    LoroCollaborationPlugin: (props: any) => {
      sync.plugin.push(props);
      sync.bound.push(react.useContext(CollaborationContext));
      return null;
    },
  };
});
jest.mock('@datalayer/primer-addons', () => {
  const react = jest.requireActual('react');
  return {
    __esModule: true,
    Box: ({ as = 'div', sx: _sx, children, ...rest }: any) =>
      react.createElement(as, rest, children),
    Collaborators: ({ collaborators, loading }: any) =>
      react.createElement(
        'ul',
        { 'aria-label': 'Collaborators', 'data-loading': String(!!loading) },
        collaborators.map((each: any) =>
          react.createElement(
            'li',
            { key: each.id, title: each.detail, 'data-color': each.color },
            each.name,
          ),
        ),
      ),
  };
});
jest.mock('@primer/react', () => {
  const react = jest.requireActual('react');
  return {
    __esModule: true,
    Label: ({ children }: any) =>
      react.createElement('span', { className: 'label' }, children),
  };
});

import { EditorCollaboration } from '../EditorCollaboration';
import { collaborationKey } from '../room';
import { CollaborationSelfContext } from '../state';
import { splitViewUser } from '../splitViewState';

let host: HTMLDivElement;
let header: HTMLDivElement;
let root: Root;
let states: any[];
const onState = (state: any) => states.push(state);

beforeEach(() => {
  host = document.createElement('div');
  header = document.createElement('div');
  document.body.append(host, header);
  root = createRoot(host);
  states = [];
  sync.joins = [];
  sync.joined = fakeRoom();
  sync.state = {
    status: 'connected',
    synced: true,
    readOnly: false,
    error: null,
  };
  sync.plugin = [];
  sync.bound = [];
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  header.remove();
});

const USER = { id: 'u-ada', name: 'Ada Lovelace', color: '#8250df' };
const options = () => ({
  url: 'ws://room',
  id: 'doc-1',
  token: 't',
  user: USER,
});
const show = (collaboration: any) =>
  act(() =>
    root.render(
      <EditorCollaboration
        collaboration={collaboration}
        header={header}
        onState={onState}
      />,
    ),
  );
const last = () => states[states.length - 1];

describe('room options', () => {
  it('join one document room, which the binding and the people share', () => {
    show(options());
    show(options());
    // One join, however many renders and whatever object the options are.
    expect(sync.joins).toHaveLength(1);
    expect(sync.joins[0]).toMatchObject({
      url: 'ws://room',
      id: 'doc-1',
      kind: 'document',
    });
    const bound = sync.plugin[sync.plugin.length - 1];
    expect(bound.room).toBe(sync.joined);
    // The server seeds a document room: nothing is bootstrapped from a client.
    expect(bound.shouldBootstrap).toBe(false);
    // A stable callback: the binding is not made again on a render.
    expect(new Set(sync.plugin.map(props => props.onInitialization)).size).toBe(
      1,
    );
  });

  it('tell the editor when the room sent the document, and who the local person is', () => {
    show(options());
    expect(last()).toMatchObject({
      key: collaborationKey(options()),
      active: true,
      initialized: false,
      readOnly: false,
      user: USER,
    });
    act(() => sync.plugin[0].onInitialization(true));
    expect(last().initialized).toBe(true);
  });
});

describe('a room the host joined', () => {
  it('is used as it is: nothing is joined here', () => {
    const room = fakeRoom({
      id: 'u-grace',
      name: 'Grace Hopper',
      color: '#1a7f37',
    });
    show(room);
    expect(sync.joins).toHaveLength(0);
    expect(sync.plugin[0].room).toBe(room);
    expect(last()).toMatchObject({ key: room, user: { name: 'Grace Hopper' } });
  });
});

describe('the header', () => {
  it('lists the others, with where they are, as presence changes', () => {
    show(options());
    const list = () =>
      Array.from(header.querySelectorAll('li')).map(item => [
        item.textContent,
        item.getAttribute('data-color'),
        item.getAttribute('title'),
      ]);
    expect(header.querySelector('[aria-label="Collaborators"]')).not.toBeNull();
    expect(list()).toEqual([]);
    act(() =>
      sync.joined.setPeers([
        {
          id: 'u-grace',
          name: 'Grace Hopper',
          color: '#1a7f37',
          focused: true,
          selection: { anchor: 'a', focus: 'a' },
        },
        {
          id: 'u-alan',
          name: 'Alan Turing',
          color: '#bc4c00',
          focused: false,
          selection: { anchor: 'a', focus: 'b' },
        },
      ]),
    );
    expect(list()).toEqual([
      ['Grace Hopper', '#1a7f37', 'Has a caret in the document'],
      ['Alan Turing', '#bc4c00', 'Has a selection in the document'],
    ]);
    // Nothing of it is drawn where the editor mounts the collaboration.
    expect(host.textContent).toBe('');
  });

  it('says a view room is view only', () => {
    show(options());
    expect(header.textContent).not.toContain('View only');
    sync.state = { ...sync.state, readOnly: true };
    show(options());
    expect(header.textContent).toContain('View only');
    expect(last().readOnly).toBe(true);
  });

  it('says the room is reconnecting once the document is here', () => {
    show(options());
    act(() => sync.plugin[0].onInitialization(true));
    sync.state = { ...sync.state, status: 'connecting', synced: false };
    show(options());
    expect(header.textContent).toContain('Reconnecting');
  });
});

describe('a room that stopped for good', () => {
  it('tells the editor why', () => {
    sync.state = {
      status: 'closed',
      synced: false,
      readOnly: false,
      error: { code: 'refused', message: 'refused', fatal: true },
    };
    show(options());
    expect(last().error).toBe('refused');
    // An error the room recovers from is not one to stop on.
    sync.state = {
      ...sync.state,
      error: { code: 'invalid', message: 'x', fatal: false },
    };
    show(options());
    expect(last().error).toBeUndefined();
  });

  it('tells the editor the document holds blocks it cannot read, by name', () => {
    show(options());
    const bound = sync.plugin[sync.plugin.length - 1];
    expect(last().error).toBeUndefined();
    act(() =>
      bound.onError({
        name: 'UnreadableDocumentError',
        code: 'unreadable_document',
        fatal: true,
        types: ['excalidraw'],
        message: 'This document holds blocks this editor cannot read: excalidraw.',
      }),
    );
    expect(last().error).toBe(
      'This document holds blocks this editor cannot read: excalidraw.',
    );
    expect(last().initialized).toBe(false);
    // A stable callback: the binding is not made again on a render.
    show(options());
    expect(new Set(sync.plugin.map(props => props.onError)).size).toBe(1);
    expect(last().error).toBe(
      'This document holds blocks this editor cannot read: excalidraw.',
    );
  });
});

describe('in a split view', () => {
  const list = () =>
    Array.from(header.querySelectorAll('li')).map(item => [
      item.textContent,
      item.getAttribute('data-color'),
      item.getAttribute('title'),
    ]);
  const showSplit = (collaboration: any, split: boolean) =>
    act(() =>
      root.render(
        <CollaborationSelfContext.Provider value={split}>
          <EditorCollaboration
            collaboration={collaboration}
            header={header}
            onState={onState}
          />
        </CollaborationSelfContext.Provider>,
      ),
    );

  it('lists the local person first, then the other connection: two of one identity', () => {
    const room = fakeRoom(USER);
    showSplit(room, true);
    const second = splitViewUser(USER);
    act(() =>
      room.setPeers([
        { ...second, focused: false, selection: { anchor: 'a', focus: 'b' } },
      ]),
    );
    expect(list()).toEqual([
      ['Ada Lovelace', '#8250df', null],
      ['Ada Lovelace', '#8250df', 'Has a selection in the document'],
    ]);
    // The local person's own place follows presence.
    act(() =>
      room.setLocal({ focused: true, selection: { anchor: 'a', focus: 'a' } }),
    );
    expect(list()[0]).toEqual([
      'Ada Lovelace',
      '#8250df',
      'Has a caret in the document',
    ]);
  });

  it('lists the others only once the view is no longer split', () => {
    const room = fakeRoom(USER);
    showSplit(room, true);
    expect(list()).toHaveLength(1);
    showSplit(room, false);
    expect(list()).toEqual([]);
  });

  it('keeps what the binding writes of its room to its own editor', () => {
    showSplit(fakeRoom(USER), true);
    const context = sync.bound[sync.bound.length - 1];
    // Not the context every editor of the page would share.
    expect(context.shared).toBeUndefined();
    expect(context).toMatchObject({ isCollabActive: false, room: null });
    // The same object on every render: the binding is not made again.
    showSplit(sync.plugin[0].room, true);
    expect(new Set(sync.bound).size).toBe(1);
  });
});
