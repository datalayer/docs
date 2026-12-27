/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The rooms of the documents of the Datalayer spaces: where the door is, as
 * whom it is asked, and what each refusal says: not shared, signed out,
 * gone, unreachable. Nothing is asked without a session.
 */

import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { DocRoomRefusal, type DocRoomDoor } from '../room';
import {
  DATALAYER_SOURCE,
  datalayerDocRoomDoorUrl,
  datalayerDocsCollaboration,
} from '../spaceRooms';

const USER = { id: 'u-ada', name: 'Ada Lovelace', color: '#8250df' };
const SPACER = 'https://core.example.org/';

const answer = (body: unknown, status = 200): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }) as unknown as Response;

const session = (
  over: Partial<Parameters<typeof datalayerDocsCollaboration>[0]> = {},
) => ({
  spacerUrl: () => SPACER as string | undefined,
  token: () => 'iam-token' as string | undefined,
  user: () => USER,
  ...over,
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("the door of a space's document", () => {
  it('is on Spacer, under the document uid', () => {
    expect(datalayerDocRoomDoorUrl(SPACER, '01J/DOC')).toBe(
      'https://core.example.org/api/spacer/v1/sync/document/01J%2FDOC',
    );
  });

  it('is asked as the person signed in, and answers a room on its own host', async () => {
    const fetched = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      answer({
        endpoint: '/api/spacer/v1/sync/ws',
        kind: 'document',
        token: 'room-token',
        access: 'view',
      }),
    );
    const rooms = datalayerDocsCollaboration(session());
    expect(rooms.source).toBe(DATALAYER_SOURCE);
    expect(rooms.user()).toEqual(USER);
    const door: DocRoomDoor = await rooms.door('01JDOC');
    expect(door).toEqual({
      endpoint: 'wss://core.example.org/api/spacer/v1/sync/ws',
      kind: 'document',
      token: 'room-token',
      access: 'view',
    });
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(fetched.mock.calls[0][0]).toBe(
      'https://core.example.org/api/spacer/v1/sync/document/01JDOC',
    );
    expect(fetched.mock.calls[0][1]).toMatchObject({
      headers: { Accept: 'application/json', Authorization: 'Bearer iam-token' },
    });
  });

  it('says a document that is not shared with the person, and opens nothing', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      answer(
        { success: false, message: 'Not authorized to access this item.' },
        403,
      ),
    );
    const refused = datalayerDocsCollaboration(session()).door('01JDOC');
    await expect(refused).rejects.toBeInstanceOf(DocRoomRefusal);
    await expect(refused).rejects.toMatchObject({
      status: 403,
      message: expect.stringMatching(/not shared with you/),
    });
  });

  it('says a document that is gone', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(answer({ detail: 'No item [01JDOC].' }, 404));
    await expect(
      datalayerDocsCollaboration(session()).door('01JDOC'),
    ).rejects.toMatchObject({
      status: 404,
      message: expect.stringMatching(/no longer in its space/),
    });
  });

  it('ends a session Spacer no longer knows, and says to sign in again', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(answer({}, 401));
    const signedOut = jest.fn();
    await expect(
      datalayerDocsCollaboration(session({ signedOut })).door('01JDOC'),
    ).rejects.toMatchObject({
      status: 401,
      message: expect.stringMatching(/sign in again/),
    });
    expect(signedOut).toHaveBeenCalledTimes(1);
  });

  it('says another refusal with its status and what the door said', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(answer({ message: 'Solr is away.' }, 503));
    await expect(
      datalayerDocsCollaboration(session()).door('01JDOC'),
    ).rejects.toThrow('The room of this document was refused (503): Solr is away.');
  });

  it('says a door that cannot be reached', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(
      datalayerDocsCollaboration(session()).door('01JDOC'),
    ).rejects.toThrow(
      'The room of this document cannot be reached: Failed to fetch',
    );
  });

  it('refuses an answer that is not a document room', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      answer({
        endpoint: '/api/spacer/v1/sync/ws',
        kind: 'deck',
        token: 't',
        access: 'update',
      }),
    );
    await expect(
      datalayerDocsCollaboration(session()).door('01JDOC'),
    ).rejects.toThrow('The door opens a deck, not a document.');
  });

  it('asks nothing without a session, or without an address for Spacer', async () => {
    const fetched = jest.spyOn(globalThis, 'fetch');
    await expect(
      datalayerDocsCollaboration(session({ token: () => undefined })).door(
        '01JDOC',
      ),
    ).rejects.toMatchObject({
      status: 401,
      message: expect.stringMatching(/Sign in to Datalayer/),
    });
    await expect(
      datalayerDocsCollaboration(session({ spacerUrl: () => '' })).door(
        '01JDOC',
      ),
    ).rejects.toThrow(/no address for the Datalayer spaces/);
    expect(fetched).not.toHaveBeenCalled();
  });
});
