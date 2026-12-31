/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The plugin, driven the way a shell drives it: built into a platform,
 * started, and then asked what it registered and told to run its commands.
 */

import {
  AgentTools,
  buildReactorFromPlugins,
  configurePlugin,
} from '@datalayer/reactor';
import {
  DOCS_COMMANDS,
  DOCS_DATA_COMMANDS,
  DOCS_PLUGIN_NAME,
  DocsPlugin,
  ShellView,
  type DocsPluginConfig,
} from '..';
import {
  DOC_EXAMPLES,
  cancelNewDoc,
  createDoc,
  docById,
  docId,
  exampleContent,
  getDocsState,
  listDocs,
  openDoc,
  plainText,
  registerDocs,
  replaceDoc,
  resetDocsState,
  slugify,
  starterContent,
} from '../store';
import agentTools from '../agentTools.json';

type Output = { components: Array<{ id: string; slot: string }> };

const startReactor = async (config: Partial<DocsPluginConfig> = {}) => {
  const reactor = buildReactorFromPlugins([
    configurePlugin(DocsPlugin, config),
  ]);
  reactor.start();
  await reactor.whenReady();
  return reactor;
};

beforeEach(() => {
  resetDocsState();
  registerDocs([
    {
      collection: 'tests',
      slug: 'one',
      title: 'One',
      content: starterContent('One'),
    },
  ]);
});

describe('DocsPlugin', () => {
  it('renders its list, view and dialog in the configured slots', async () => {
    const reactor = await startReactor({
      listSlot: 'left',
      slot: 'centre',
      dialogSlot: 'top',
    });
    const output = reactor.getOutput<Output>(DOCS_PLUGIN_NAME);
    expect(output?.components.map(c => [c.id, c.slot])).toEqual([
      ['docs-list', 'left'],
      ['docs-view', 'centre'],
      ['docs-dialogs', 'top'],
    ]);
  });

  it('joins the shell view selector, unless told not to', async () => {
    const withView = await startReactor();
    expect(withView.getContributions(ShellView).map(c => c.value)).toEqual([
      { id: 'docs', title: 'Docs', order: 30 },
    ]);
    const without = await startReactor({ shellView: false });
    expect(without.getContributions(ShellView)).toEqual([]);
  });

  it('registers every command, and declares them as agent tools', async () => {
    const reactor = await startReactor();
    const commands = reactor
      .listCommands()
      .filter(c => c.plugin === DOCS_PLUGIN_NAME);
    expect(commands.map(c => c.id).sort()).toEqual(
      [
        ...Object.values(DOCS_COMMANDS),
        ...Object.values(DOCS_DATA_COMMANDS),
      ].sort(),
    );
    const [bundle] = reactor.getContributions(AgentTools).map(c => c.value);
    expect(bundle.commands.map(c => c.command)).toEqual(
      agentTools.commands.map(c => c.command),
    );
    for (const { command } of agentTools.commands) {
      expect(commands.map(c => c.id)).toContain(command);
    }
  });

  it('opens, lists and starts documents from the commands', async () => {
    const reactor = await startReactor();
    expect(await reactor.executeCommand(DOCS_COMMANDS.open, {})).toMatchObject({
      ok: false,
    });
    expect(
      await reactor.executeCommand(DOCS_COMMANDS.open, { id: 'tests/one' }),
    ).toEqual({
      ok: true,
      id: 'tests/one',
    });
    expect(getDocsState().selected).toBe('tests/one');
    await reactor.executeCommand(DOCS_COMMANDS.list);
    expect(getDocsState().selected).toBeUndefined();
    await reactor.executeCommand(DOCS_COMMANDS.create);
    expect(getDocsState().creating).toBe(true);
  });

  it('reads, creates, replaces and deletes documents as data', async () => {
    const reactor = await startReactor();
    const read = await reactor.executeCommand<
      { id: string },
      { title: string; text: string }
    >(DOCS_DATA_COMMANDS.getDoc, { id: 'tests/one' });
    expect(read.title).toBe('One');
    expect(read.text.split('\n')[0]).toBe('One');
    const created = await reactor.executeCommand(DOCS_DATA_COMMANDS.createDoc, {
      slug: 'two',
      title: 'Two',
    });
    expect(created).toEqual({
      id: 'two',
      collection: '',
      slug: 'two',
      title: 'Two',
    });
    expect(getDocsState().selected).toBe('two');
    await expect(
      reactor.executeCommand(DOCS_DATA_COMMANDS.createDoc, {
        slug: 'two',
        title: 'Two',
      }),
    ).rejects.toThrow('already');
    await reactor.executeCommand(DOCS_DATA_COMMANDS.updateDoc, {
      id: 'two',
      content: starterContent('Changed'),
    });
    expect(plainText(docById('two')!.content).split('\n')[0]).toBe('Changed');
    await expect(
      reactor.executeCommand(DOCS_DATA_COMMANDS.updateDoc, {
        id: 'two',
        content: { nope: 1 },
      }),
    ).rejects.toThrow('root');
    await reactor.executeCommand(DOCS_DATA_COMMANDS.deleteDoc, { id: 'two' });
    expect(listDocs().map(d => d.slug)).toEqual(['one']);
  });

  it('starts a document as a copy of an example, and refuses an unknown one', async () => {
    const reactor = await startReactor();
    const [example] = DOC_EXAMPLES;
    await reactor.executeCommand(DOCS_DATA_COMMANDS.createDoc, {
      slug: 'weekly',
      title: 'Weekly',
      example: example.id,
    });
    expect(docById('weekly')!.content).toEqual(
      exampleContent(example.id, 'Weekly'),
    );
    expect(plainText(docById('weekly')!.content).split('\n')[0]).toBe('Weekly');
    await expect(
      reactor.executeCommand(DOCS_DATA_COMMANDS.createDoc, {
        slug: 'other',
        title: 'Other',
        example: 'nope',
      }),
    ).rejects.toThrow('There is no example "nope"');
    await expect(
      reactor.executeCommand(DOCS_DATA_COMMANDS.createDoc, {
        slug: 'other',
        title: 'Other',
        example: example.id,
        content: starterContent('Other'),
      }),
    ).rejects.toThrow('not both');
    await expect(
      reactor.executeCommand(DOCS_DATA_COMMANDS.createDoc, {
        slug: 'other',
        title: 'Other',
        example: 3,
      }),
    ).rejects.toThrow('must be the id of an example');
    expect(docById('other')).toBeUndefined();
    const [create] = agentTools.commands.filter(
      c => c.command === DOCS_DATA_COMMANDS.createDoc,
    );
    expect(
      (
        create.parameters!.properties as unknown as {
          example: { enum: string[] };
        }
      ).example.enum,
    ).toEqual(DOC_EXAMPLES.map(e => e.id));
  });

  it('opens New document on an example, or says why it cannot', async () => {
    const reactor = await startReactor();
    const [, example] = DOC_EXAMPLES;
    expect(
      await reactor.executeCommand(DOCS_COMMANDS.create, {
        example: example.id,
      }),
    ).toEqual({ ok: true });
    expect(getDocsState()).toMatchObject({
      creating: true,
      creatingFrom: example.id,
    });
    cancelNewDoc();
    expect(
      await reactor.executeCommand(DOCS_COMMANDS.create, { example: 'nope' }),
    ).toMatchObject({ ok: false, error: expect.stringContaining('nope') });
    expect(getDocsState().creating).toBe(false);
    const created = await createDoc({
      title: 'From the dialog',
      collection: 'notes',
      example: example.id,
    });
    expect(docId(created)).toBe('notes/from-the-dialog');
    expect(created.content).toEqual(
      exampleContent(example.id, 'From the dialog'),
    );
    expect(getDocsState().creatingFrom).toBeUndefined();
  });

  it('starts the editor again from a command’s change, and drops its late save', async () => {
    const reactor = await startReactor();
    const revision = docById('tests/one')!.revision ?? 0;
    // The editor's own save: the same editor goes on.
    await replaceDoc(
      'tests/one',
      { content: starterContent('Typed') },
      { revision },
    );
    expect(docById('tests/one')!.revision).toBe(revision);
    const changed = reactor.executeCommand(DOCS_DATA_COMMANDS.updateDoc, {
      id: 'tests/one',
      content: starterContent('By the agent'),
    });
    // Asked while the change is written, from the content before it.
    const late = replaceDoc(
      'tests/one',
      { content: starterContent('Typed') },
      { revision },
    );
    await Promise.all([changed, late]);
    const doc = docById('tests/one')!;
    expect(doc.revision).toBe(revision + 1);
    expect(plainText(doc.content).split('\n')[0]).toBe('By the agent');
  });

  it('saves through the backend it was given', async () => {
    const calls: Array<[string, string | undefined]> = [];
    (globalThis as { fetch?: unknown }).fetch = jest.fn(
      async (url: string, init?: RequestInit) => {
        calls.push([url, init?.method]);
        return {
          ok: true,
          status: init?.method === 'DELETE' ? 204 : 200,
          json: async () => (init?.method ? {} : []),
          text: async () => '',
        };
      },
    );
    const reactor = await startReactor({ backendUrl: 'http://docs.test/' });
    await reactor.executeCommand(DOCS_DATA_COMMANDS.createDoc, {
      slug: 'three',
      title: 'Three',
    });
    openDoc('three');
    await reactor.executeCommand(DOCS_DATA_COMMANDS.deleteDoc, { id: 'three' });
    expect(calls).toEqual([
      ['http://docs.test/documents', undefined],
      ['http://docs.test/documents', 'POST'],
      ['http://docs.test/documents/three', 'DELETE'],
    ]);
    delete (globalThis as { fetch?: unknown }).fetch;
  });
});

describe('the store', () => {
  it('makes slugs from titles', () => {
    expect(slugify('Été 2026: notes!')).toBe('ete-2026-notes');
    expect(slugify('!!!')).toBe('document');
  });
});
