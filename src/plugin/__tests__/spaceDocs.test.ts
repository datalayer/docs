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
 */

import {
  artifactOpeners,
  buildReactorFromPlugins,
  openArtifact,
  resolveArtifactOpener,
  type OpenArtifactRequest,
} from '@datalayer/reactor';
import { DocsPlugin } from '..';
import {
  configureDocsBackend,
  docById,
  getDocsState,
  openSpaceDoc,
  removeDoc,
  replaceDoc,
  resetDocsState,
  starterContent,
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
