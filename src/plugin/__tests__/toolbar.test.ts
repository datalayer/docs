/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The open document's header as a contribution point: what the toolbar
 * plugin contributes, what the header makes of it, what another plugin adds,
 * and the commands run from the registry as the header runs them.
 */

import {
  buildReactorFromPlugins,
  contribution,
  definePlugin,
} from '@datalayer/reactor';
import {
  DOCS_PLUGIN_NAME,
  DOCS_TOOLBAR_COMMANDS,
  DOCS_TOOLBAR_PLUGIN_NAME,
  DocActions,
  DocBlocks,
  DocsPlugin,
  docHeaderItems,
  docsShellPlugins,
  setOpenDocEditor,
  type DocActionResult,
  type DocActionTarget,
} from '..';
import {
  DOC_EXAMPLES,
  docById,
  docId,
  getDocsState,
  isExampleDoc,
  openDoc,
  openExample,
  plainText,
  registerDocs,
  resetDocsState,
  starterContent,
} from '../store';
import { documentFile, documentYaml } from '../spec';
import { parseDocsFile } from '../../embed/docsFile';

const sent: string[] = [];
const ReviewPlugin = definePlugin({
  name: '@acme/review',
  commands: [
    {
      id: 'acme.review.send',
      name: 'Send for review',
      execute: (): DocActionResult => {
        sent.push(getDocsState().selected ?? '');
        return { ok: true, message: 'Sent for review.' };
      },
    },
    {
      id: 'acme.review.exportPdf',
      name: 'Export as PDF',
      description: 'The document, paginated',
      octicon: 'download',
      execute: (): DocActionResult => ({ ok: true }),
    },
  ],
  contributes: [
    contribution(
      DocActions,
      { command: 'acme.review.send' },
      { id: 'send', order: 15 },
    ),
    contribution(
      DocActions,
      { command: 'acme.review.exportPdf', menu: 'Export' },
      { id: 'export-pdf', order: 25 },
    ),
    // Names a command nobody registered: left out of the header.
    contribution(DocActions, { command: 'acme.absent' }, { id: 'absent' }),
  ],
});

const start = async (
  ...more: Parameters<typeof buildReactorFromPlugins>[0]
) => {
  const reactor = buildReactorFromPlugins([...docsShellPlugins(), ...more]);
  reactor.start();
  await reactor.whenReady();
  return reactor;
};

const target = (id: string): DocActionTarget => {
  const entry = docById(id)!;
  return { id, entry, example: isExampleDoc(entry) };
};

const shape = (items: ReturnType<typeof docHeaderItems>) =>
  items.map(item =>
    item.kind === 'button'
      ? item.entry.label
      : [item.menu, ...item.entries.map(entry => entry.label)],
  );

const OWN = [
  ['Export', 'Export', 'Export this section'],
  ['Import', 'Import', 'Add its content', 'Add a section'],
];

beforeEach(() => {
  resetDocsState();
  sent.length = 0;
  registerDocs([
    {
      collection: 'tests',
      slug: 'one',
      title: 'One',
      content: starterContent('One'),
    },
  ]);
  openDoc('tests/one');
});

describe('datalayer.docs.action', () => {
  it("holds the header's entries, each naming a command of the toolbar plugin", async () => {
    const reactor = await start();
    const entries = reactor.getContributions(DocActions);
    expect(entries.map(entry => entry.id)).toEqual([
      'copy-example',
      'export-document',
      'export-section',
      'import-document',
      'import-content',
      'import-section',
    ]);
    expect(entries.map(entry => entry.value.command).sort()).toEqual(
      Object.values(DOCS_TOOLBAR_COMMANDS).sort(),
    );
    for (const entry of entries) {
      expect(reactor.getCommand(entry.value.command)?.plugin).toBe(
        DOCS_TOOLBAR_PLUGIN_NAME,
      );
    }
    expect(reactor.getManifest(DOCS_PLUGIN_NAME)).toBeDefined();
  });

  it('draws Export and Import as two menus; Make a copy only on an example', async () => {
    const reactor = await start();
    const header = (id: string) =>
      docHeaderItems(
        reactor.getContributions(DocActions),
        name => reactor.getCommand(name),
        target(id),
      );
    const mine = header('tests/one');
    expect(shape(mine)).toEqual(OWN);
    expect(
      mine.every(
        item => item.kind === 'menu' && item.entries.every(e => e.enabled),
      ),
    ).toBe(true);

    const example = openExample(DOC_EXAMPLES[0].id);
    const shown = header(docId(example));
    expect(shape(shown)).toEqual(['Make a copy', ...OWN]);
    // Read-only: nothing is imported into an example; it is exported still.
    const [copy, exported, imported] = shown;
    expect(copy.kind === 'button' && copy.entry.action.primary).toBe(true);
    expect(
      exported.kind === 'menu' && exported.entries.every(e => e.enabled),
    ).toBe(true);
    expect(
      imported.kind === 'menu' && imported.entries.some(e => e.enabled),
    ).toBe(false);
  });

  it("takes another plugin's entries, in order, and loses them with the plugin", async () => {
    const reactor = await start(ReviewPlugin);
    const header = () =>
      shape(
        docHeaderItems(
          reactor.getContributions(DocActions),
          name => reactor.getCommand(name),
          target('tests/one'),
        ),
      );
    expect(header()).toEqual([
      'Send for review',
      ['Export', 'Export', 'Export this section', 'Export as PDF'],
      OWN[1],
    ]);
    await expect(reactor.executeCommand('acme.review.send')).resolves.toEqual({
      ok: true,
      message: 'Sent for review.',
    });
    expect(sent).toEqual(['tests/one']);
    reactor.disable('@acme/review');
    expect(header()).toEqual(OWN);
  });

  it('has no button without the toolbar plugin: the header draws what is contributed', async () => {
    const reactor = buildReactorFromPlugins([DocsPlugin]);
    reactor.start();
    await reactor.whenReady();
    expect(reactor.getContributions(DocActions)).toEqual([]);
    expect(reactor.getContributions(DocBlocks)).toEqual([]);
    expect(
      reactor.getCommand(DOCS_TOOLBAR_COMMANDS.exportDocument),
    ).toBeUndefined();
  });
});

describe("the header's commands, from the registry", () => {
  it('imports a file handed in, a .docs file or a YAML spec, into the open document', async () => {
    const reactor = await start();
    await expect(
      reactor.executeCommand(DOCS_TOOLBAR_COMMANDS.importDocument, {
        file: {
          name: 'two.docs',
          text: documentFile('Two', starterContent('Imported words')),
        },
      }),
    ).resolves.toEqual({ ok: true });
    expect(plainText(docById('tests/one')!.content)).toContain(
      'Imported words',
    );
    const yaml = documentYaml('Three', starterContent('From a spec'));
    await reactor.executeCommand(DOCS_TOOLBAR_COMMANDS.importDocument, {
      file: { name: 'three.yaml', text: yaml },
    });
    expect(plainText(docById('tests/one')!.content)).toContain('From a spec');
    // A whole document is not a section.
    await expect(
      reactor.executeCommand(DOCS_TOOLBAR_COMMANDS.importSection, {
        file: { name: 'three.yaml', text: yaml },
      }),
    ).rejects.toThrow();
  });

  it('exports what the editor on screen holds, ahead of the catalog, as <id>.docs', async () => {
    const reactor = await start();
    const texts: string[] = [];
    const names: string[] = [];
    URL.createObjectURL = jest.fn((blob: Blob) => {
      const reader = new FileReader();
      reader.onload = () => texts.push(reader.result as string);
      reader.readAsText(blob);
      return 'blob:x';
    }) as never;
    URL.revokeObjectURL = jest.fn() as never;
    jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        names.push(this.download);
      });
    // No section was chosen yet.
    await expect(
      reactor.executeCommand(DOCS_TOOLBAR_COMMANDS.exportSection),
    ).rejects.toThrow('Which section?');
    const typed = starterContent('Typed since');
    const leave = setOpenDocEditor({
      id: 'tests/one',
      content: () => typed,
      block: () => 0,
    });
    await reactor.executeCommand(DOCS_TOOLBAR_COMMANDS.exportDocument);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(names).toEqual(['tests-one.docs']);
    expect(parseDocsFile(texts[0])).toEqual({ title: 'One', content: typed });
    await reactor.executeCommand(DOCS_TOOLBAR_COMMANDS.exportSection);
    expect(names).toHaveLength(2);
    expect(names[1]).toMatch(/^tests-one\..+\.section\.yaml$/);
    leave();
    jest.restoreAllMocks();
  });

  it('refuses what cannot run: a copy of a document that is no example, an import into one that is', async () => {
    const reactor = await start();
    await expect(
      reactor.executeCommand(DOCS_TOOLBAR_COMMANDS.copyExample),
    ).rejects.toThrow('not available');
    const example = openExample(DOC_EXAMPLES[0].id);
    await expect(
      reactor.executeCommand(DOCS_TOOLBAR_COMMANDS.importDocument, {
        file: { name: 'x.docs', text: '{}' },
      }),
    ).rejects.toThrow('not available');
    await reactor.executeCommand(DOCS_TOOLBAR_COMMANDS.copyExample);
    expect(getDocsState().creating).toBe(true);
    expect(getDocsState().creatingFrom).toBe(example.slug);
  });
});
