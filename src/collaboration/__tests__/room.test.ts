/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The editor's collaboration prop and its door: what is a room and what are
 * options, when the door is asked (once to open, once per reconnection,
 * never otherwise), what a door may answer, and the local server's door,
 * identity and links.
 */

import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  DocRoomRefusal,
  collaborationKey,
  doorRoomOptions,
  fetchDocRoomDoor,
  isDocRoom,
  readDocRoomDoor,
  type DocRoom,
  type DocRoomDoor,
} from '../room';
import { localDocsCollaboration } from '../localServer';

const USER = { id: 'u-ada', name: 'Ada Lovelace', color: '#8250df' };
const DOOR: DocRoomDoor = {
  endpoint: 'wss://example.org/api/spacer/v1/sync/ws',
  kind: 'document',
  token: 't-1',
  access: 'update',
};

const answer = (body: unknown, status = 200): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }) as unknown as Response;

afterEach(() => {
  jest.restoreAllMocks();
});

describe('the collaboration prop', () => {
  const room = {
    whenSynced: async () => undefined,
    on: () => () => undefined,
  } as unknown as DocRoom;
  const options = { url: 'ws://room', id: 'doc-1', user: USER };

  it('is a room the host joined, or the options of one to join', () => {
    expect(isDocRoom(room)).toBe(true);
    expect(isDocRoom(options)).toBe(false);
    expect(isDocRoom(undefined)).toBe(false);
  });

  it('is the same collaboration while the room, or the address and the document, are', () => {
    expect(collaborationKey(room)).toBe(room);
    expect(collaborationKey(options)).toBe(collaborationKey({ ...options }));
    expect(collaborationKey(options)).not.toBe(
      collaborationKey({ ...options, id: 'doc-2' }),
    );
    expect(collaborationKey(undefined)).toBeUndefined();
  });
});

describe('a door', () => {
  it('is asked once to open the room, and once more per reconnection', async () => {
    let asked = 0;
    const door = async (): Promise<DocRoomDoor> => {
      asked += 1;
      return { ...DOOR, token: `t-${asked}` };
    };
    const options = await doorRoomOptions(door, 'doc-1', USER);
    expect(asked).toBe(1);
    expect(options).toMatchObject({
      url: DOOR.endpoint,
      id: 'doc-1',
      user: USER,
      readOnly: false,
    });
    const token = options.token as () => Promise<string>;
    // The first connection uses the token the door already gave.
    expect(await token()).toBe('t-1');
    expect(asked).toBe(1);
    // A reconnection asks for one that is still good.
    expect(await token()).toBe('t-2');
    expect(await token()).toBe('t-3');
    expect(asked).toBe(3);
  });

  it('says a view room is read-only before the room does', async () => {
    const options = await doorRoomOptions(
      async () => ({ ...DOOR, access: 'view' }),
      'doc-1',
      USER,
    );
    expect(options.readOnly).toBe(true);
  });

  it('refuses an answer that is not a document room', () => {
    expect(readDocRoomDoor(DOOR)).toEqual(DOOR);
    expect(() => readDocRoomDoor({ ...DOOR, kind: 'deck' })).toThrow(
      'opens a deck, not a document',
    );
    for (const wrong of [
      null,
      {},
      { ...DOOR, endpoint: 'https://example.org' },
      { ...DOOR, token: '' },
      { ...DOOR, access: 'admin' },
    ]) {
      expect(() => readDocRoomDoor(wrong)).toThrow('The door did not answer');
    }
  });

  it('takes an endpoint given as a path on the door\'s own host', () => {
    const path = { ...DOOR, endpoint: '/api/spacer/v1/sync/ws' };
    expect(
      readDocRoomDoor(path, 'https://example.org/api/spacer/v1/sync/document/d1')
        .endpoint,
    ).toBe('wss://example.org/api/spacer/v1/sync/ws');
    expect(
      readDocRoomDoor(path, 'http://127.0.0.1:8798/sync/document/d1').endpoint,
    ).toBe('ws://127.0.0.1:8798/api/spacer/v1/sync/ws');
    expect(() => readDocRoomDoor(path)).toThrow('The door did not answer');
    expect(() =>
      readDocRoomDoor(
        { ...DOOR, endpoint: '//evil.example/ws' },
        'https://example.org/door',
      ),
    ).toThrow('The door did not answer');
  });

  it('is fetched with what the host sends, and says a refusal', async () => {
    const fetched = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(answer(DOOR))
      .mockResolvedValueOnce(answer({ detail: 'No document doc-9' }, 404));
    const door = await fetchDocRoomDoor('https://example.org/door/doc-1', {
      headers: { Authorization: 'Bearer abc' },
    });
    expect(door).toEqual(DOOR);
    expect(fetched.mock.calls[0][1]).toMatchObject({
      headers: { Accept: 'application/json', Authorization: 'Bearer abc' },
    });
    const refused = fetchDocRoomDoor('https://example.org/door/doc-9');
    await expect(refused).rejects.toThrow('No document doc-9');
    // With its status, for a host that words each refusal itself.
    await expect(refused).rejects.toBeInstanceOf(DocRoomRefusal);
    await expect(refused).rejects.toMatchObject({ status: 404 });
  });
});

describe('the local server', () => {
  const local = { ...DOOR, endpoint: 'ws://127.0.0.1:8798/sync/ws' };

  it('says who the reader is once, and opens rooms and makes links for its owner', async () => {
    const fetched = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(answer({ ...USER, owner: true }))
      .mockResolvedValueOnce(answer(local))
      .mockResolvedValueOnce(
        answer({ id: 's-1', path: '/documents/t/one?share=abc' }, 201),
      )
      .mockResolvedValueOnce(answer([{ id: 's-1' }, { id: 's-2' }]))
      .mockResolvedValue(answer(undefined, 204));
    const collaboration = await localDocsCollaboration(
      'http://127.0.0.1:8798/',
      '/sync',
      '?as=Grace',
      'http://127.0.0.1:8798',
    );
    expect(fetched.mock.calls[0][0]).toBe(
      'http://127.0.0.1:8798/sync/user?name=Grace',
    );
    expect(collaboration.user).toEqual(USER);

    expect(await collaboration.door('t/one')).toEqual(local);
    expect(fetched.mock.calls[1][0]).toBe(
      'http://127.0.0.1:8798/sync/document/t/one',
    );

    const link = await collaboration.links!.create('t/one', 'view');
    expect(link.url).toBe('http://127.0.0.1:8798/documents/t/one?share=abc');
    expect(fetched.mock.calls[2][0]).toBe(
      'http://127.0.0.1:8798/sync/shares/document/t/one',
    );
    expect(fetched.mock.calls[2][1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({ access: 'view' }),
    });

    expect(await collaboration.links!.revokeAll('t/one')).toBe(2);
    expect(
      fetched.mock.calls.slice(4).map(call => [call[0], call[1]?.method]),
    ).toEqual([
      ['http://127.0.0.1:8798/sync/shares/s-1', 'DELETE'],
      ['http://127.0.0.1:8798/sync/shares/s-2', 'DELETE'],
    ]);
    // Who the reader is was asked once: opening a room does not ask again.
    expect(
      fetched.mock.calls.filter(call => String(call[0]).includes('/sync/user')),
    ).toHaveLength(1);
  });

  it('opens what a link gives, as a guest who makes no link', async () => {
    const fetched = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        answer({
          id: 'local:Guest',
          name: 'Guest',
          color: '#0969da',
          owner: false,
        }),
      )
      .mockResolvedValueOnce(
        answer({ ...local, token: 'abc', access: 'view' }),
      );
    const collaboration = await localDocsCollaboration(
      'http://127.0.0.1:8798',
      '/sync',
      '?share=abc',
      'http://127.0.0.1:8798',
    );
    expect(fetched.mock.calls[0][0]).toBe(
      'http://127.0.0.1:8798/sync/user?share=abc',
    );
    expect(collaboration.links).toBeUndefined();
    const door = await collaboration.door('t/one');
    expect(fetched.mock.calls[1][0]).toBe(
      'http://127.0.0.1:8798/sync/document/t/one?share=abc',
    );
    expect(door.access).toBe('view');
  });

  it('fails when the server does not say who the reader is', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(answer({ detail: 'nope' }, 500));
    await expect(
      localDocsCollaboration('http://h', '/sync', '', 'http://h'),
    ).rejects.toThrow('nope');
  });
});
