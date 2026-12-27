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
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { DocsCollaboration } from '../../collaboration/localServer';
import type { DocRoomDoor } from '../../collaboration/room';
import { isViewOnlyDoc, resetDocsState } from '../store';
import { useDocRoom, type DocRoomState } from '../useDocRoom';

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
