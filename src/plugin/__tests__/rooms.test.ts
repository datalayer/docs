/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The documents that are rooms: which ones, what the catalog keeps of them
 * (a copy that follows the editor and saves nothing), what a view room
 * refuses, and the Share button's commands.
 */

import { buildReactorFromPlugins } from '@datalayer/reactor';
import type { DocsCollaboration } from '../../collaboration/localServer';
import { DOCS_SHARE_COMMANDS, DocsSharePlugin } from '../share';
import {
  configureDocsBackend,
  configureDocsCollaboration,
  docById,
  isRoomDoc,
  isViewOnlyDoc,
  mirrorDoc,
  openDoc,
  registerDocs,
  removeDoc,
  replaceDoc,
  resetDocsState,
  setDocViewOnly,
  starterContent,
} from '../store';

const USER = { id: 'local:ada', name: 'Ada', color: '#8250df' };
const DOOR = {
  endpoint: 'ws://127.0.0.1:8798/sync/ws',
  kind: 'document',
  token: 't',
  access: 'update' as const,
};

const fetchMock = jest.fn();
const links = {
  create: jest.fn(async (id: string, access: string) => ({
    url: `http://127.0.0.1:8798/documents/${id}?share=${access}-token`,
  })),
  revokeAll: jest.fn(async () => 2),
};
const collaboration = (withLinks = true): DocsCollaboration => ({
  door: async () => DOOR,
  user: USER,
  ...(withLinks ? { links } : {}),
});

const doc = (source: 'backend' | 'host') => ({
  collection: 't',
  slug: 'one',
  title: 'One',
  content: starterContent('One'),
  source,
});

beforeEach(() => {
  resetDocsState();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({}),
  });
  (globalThis as { fetch?: unknown }).fetch = fetchMock;
  links.create.mockClear();
  links.revokeAll.mockClear();
});

describe('a document that is a room', () => {
  it('is one the backend keeps, when the plugin was given a collaboration', () => {
    expect(isRoomDoc(doc('backend'))).toBe(false);
    configureDocsBackend('http://127.0.0.1:8798');
    expect(isRoomDoc(doc('backend'))).toBe(false);
    configureDocsCollaboration(collaboration());
    expect(isRoomDoc(doc('backend'))).toBe(true);
    expect(isRoomDoc({ source: 'session' })).toBe(true);
    // The host's, a space's, an example: edited alone.
    expect(isRoomDoc(doc('host'))).toBe(false);
    expect(isRoomDoc({ source: 'space' })).toBe(false);
    expect(isRoomDoc({ source: 'example' })).toBe(false);
  });

  it('has a copy in the catalog that follows its editor and saves nothing', () => {
    configureDocsBackend('http://127.0.0.1:8798');
    registerDocs([doc('backend')], 'backend');
    const typed = starterContent('Typed');
    mirrorDoc('t/one', typed);
    expect(docById('t/one')?.content).toBe(typed);
    // The room's server keeps the document: the editor is not started again.
    expect(docById('t/one')?.revision).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('open to view only refuses every write from this page', async () => {
    configureDocsBackend('http://127.0.0.1:8798');
    registerDocs([doc('backend')], 'backend');
    setDocViewOnly('t/one', true);
    expect(isViewOnlyDoc('t/one')).toBe(true);
    await expect(
      replaceDoc('t/one', { content: starterContent('Changed') }),
    ).rejects.toThrow('open to view only');
    await expect(removeDoc('t/one')).rejects.toThrow('open to view only');
    expect(fetchMock).not.toHaveBeenCalled();
    setDocViewOnly('t/one', false);
    await replaceDoc('t/one', { content: starterContent('Changed') });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

const started = async () => {
  const reactor = buildReactorFromPlugins([DocsSharePlugin]);
  reactor.start();
  await reactor.whenReady();
  return reactor;
};

describe('the Share button', () => {
  const written: string[] = [];
  beforeEach(() => {
    written.length = 0;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        clipboard: {
          writeText: async (text: string) => void written.push(text),
        },
      },
    });
    configureDocsBackend('http://127.0.0.1:8798');
    registerDocs([doc('backend')], 'backend');
    openDoc('t/one');
  });

  it('copies a link to view or to edit the open document, and removes its links', async () => {
    configureDocsCollaboration(collaboration());
    const reactor = await started();
    expect(
      reactor.getCommand(DOCS_SHARE_COMMANDS.viewLink)?.isEnabled?.(),
    ).toBe(true);

    const viewed = await reactor.executeCommand<unknown, { message: string }>(
      DOCS_SHARE_COMMANDS.viewLink,
    );
    expect(links.create).toHaveBeenLastCalledWith('t/one', 'view');
    expect(written).toEqual([
      'http://127.0.0.1:8798/documents/t/one?share=view-token',
    ]);
    expect(viewed.message).toContain(
      'to view this document is on the clipboard',
    );

    await reactor.executeCommand(DOCS_SHARE_COMMANDS.updateLink);
    expect(links.create).toHaveBeenLastCalledWith('t/one', 'update');

    const removed = await reactor.executeCommand<unknown, { message: string }>(
      DOCS_SHARE_COMMANDS.removeLinks,
    );
    expect(links.revokeAll).toHaveBeenCalledWith('t/one');
    expect(removed.message).toContain('2 links removed');
  });

  it('is off for a reader whose host makes no link', async () => {
    configureDocsCollaboration(collaboration(false));
    const reactor = await started();
    expect(
      reactor.getCommand(DOCS_SHARE_COMMANDS.viewLink)?.isEnabled?.(),
    ).toBe(false);
    await expect(
      reactor.executeCommand(DOCS_SHARE_COMMANDS.viewLink),
    ).rejects.toThrow();
    expect(links.create).not.toHaveBeenCalled();
  });
});
