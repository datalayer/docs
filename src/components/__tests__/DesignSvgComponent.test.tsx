/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The design SVG block: an SVG of the Datalayer design library, by name.
 *
 * The node keeps the name and is saved with the document; the insert
 * command puts one in; the block draws the library's SVG of its name, in the
 * document's palette when the document has a theme store; and *Change* opens
 * the picker, whose search narrows the thumbnails and whose pick replaces
 * the SVG. The decks' design-svg plugin is stood in for: what is tested is
 * what the block does with its list.
 */

import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $getRoot,
  $nodesOfType,
  createEditor,
  type LexicalEditor,
} from 'lexical';
import { ThemeProvider } from '@primer/react';

const drawn: { name: string; props: Record<string, unknown> }[] = [];

jest.mock(
  '@datalayer/decks/plugin/design-svg/eager',
  () => {
    const svg = (name: string, description: string) => {
      const Component = (props: Record<string, unknown>) => {
        drawn.push({ name, props });
        return <svg data-drawn={name} />;
      };
      return { point: {}, value: { name, Component, description } };
    };
    return {
      __esModule: true,
      DecksDesignSvgEagerPlugin: {
        contributes: [
          svg('SvgDeckArtifact', 'The “Deck Artifact” illustration.'),
          svg('SvgAgentsHero', 'The “Agents Hero” illustration.'),
        ],
      },
    };
  },
  { virtual: true },
);

jest.mock(
  '@datalayer/decks/plugin/design-svg',
  () => ({
    __esModule: true,
    DECKS_DESIGN_SVG_PROVIDER: 'Datalayer Design SVG',
  }),
  { virtual: true },
);

import DesignSvgComponent from '../DesignSvgComponent';
import {
  $createDesignSvgNode,
  DesignSvgNode,
} from '../../nodes/DesignSvgNode';
import {
  INSERT_DESIGN_SVG_COMMAND,
  registerDesignSvg,
} from '../../extensions/DesignSvgExtension';
import { DocThemeStoreContext } from '../../context/DocThemeStoreContext';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  document.body.innerHTML = '';
  root = null;
  container = null;
  drawn.length = 0;
});

/** Let the fetched list, the lazy picker and their renders settle. */
const settle = async () => {
  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
  }
};

function Block({ onEditor }: { onEditor: (editor: LexicalEditor) => void }) {
  const [editor] = useLexicalComposerContext();
  onEditor(editor);
  const { key, name } = editor.read(() => {
    const node = $nodesOfType(DesignSvgNode)[0];
    return { key: node.getKey(), name: node.getName() };
  });
  return (
    <DesignSvgComponent
      className={{ base: '', focus: '' }}
      format={null}
      nodeKey={key}
      name={name}
    />
  );
}

async function mount(
  name: string,
  { editable = true, dark = false }: { editable?: boolean; dark?: boolean } = {},
) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  let editor: LexicalEditor | null = null;
  const store = () => ({
    theme: 'datalayer',
    colorMode: dark ? 'dark' : 'light',
  });
  await act(async () => {
    root!.render(
      <ThemeProvider>
        <DocThemeStoreContext.Provider value={store}>
          <LexicalComposer
            initialConfig={{
              namespace: 'design-svg-test',
              nodes: [DesignSvgNode],
              editable,
              onError: error => {
                throw error;
              },
              editorState: () => {
                $getRoot().append($createDesignSvgNode(name));
              },
            }}
          >
            <Block onEditor={e => (editor = e)} />
          </LexicalComposer>
        </DocThemeStoreContext.Provider>
      </ThemeProvider>,
    );
  });
  await settle();
  return editor!;
}

describe('the design SVG node', () => {
  it('keeps its name through JSON and the clipboard', () => {
    const editor = createEditor({
      nodes: [DesignSvgNode],
      onError: error => {
        throw error;
      },
    });
    editor.update(
      () => {
        $getRoot().append($createDesignSvgNode('SvgDeckArtifact'));
      },
      { discrete: true },
    );
    const json = editor.getEditorState().toJSON();
    const saved = (json.root.children as { type: string; name?: string }[])[0];
    expect(saved).toMatchObject({
      type: 'design-svg',
      version: 1,
      name: 'SvgDeckArtifact',
    });
    const again = editor.parseEditorState(JSON.stringify(json));
    again.read(() => {
      expect($nodesOfType(DesignSvgNode)[0].getName()).toBe('SvgDeckArtifact');
    });
    editor.getEditorState().read(() => {
      const { element } = $nodesOfType(DesignSvgNode)[0].exportDOM();
      expect(
        (element as HTMLElement).getAttribute('data-lexical-design-svg'),
      ).toBe('SvgDeckArtifact');
    });
  });

  it('is inserted by its command, by name', () => {
    const editor = createEditor({
      nodes: [DesignSvgNode],
      onError: error => {
        throw error;
      },
    });
    registerDesignSvg(editor);
    editor.update(
      () => {
        $getRoot().select();
        editor.dispatchCommand(INSERT_DESIGN_SVG_COMMAND, 'SvgAgentsHero');
      },
      { discrete: true },
    );
    editor.getEditorState().read(() => {
      expect($nodesOfType(DesignSvgNode).map(node => node.getName())).toEqual([
        'SvgAgentsHero',
      ]);
    });
  });

  it('is refused by an editor that does not have it', () => {
    const bare = createEditor({ nodes: [], onError: () => undefined });
    expect(() => registerDesignSvg(bare)).toThrow(/DesignSvgNode not registered/);
  });
});

describe('the design SVG block', () => {
  it('draws the library’s SVG of its name, in the document’s palette', async () => {
    await mount('SvgDeckArtifact');
    expect(container!.querySelector('[data-drawn=SvgDeckArtifact]')).not.toBeNull();
    const light = drawn.at(-1)!.props.colors as Record<string, string>;
    expect(light).toBeDefined();
    act(() => root?.unmount());
    root = null;
    drawn.length = 0;
    await mount('SvgDeckArtifact', { dark: true });
    const dark = drawn.at(-1)!.props.colors as Record<string, string>;
    expect(dark).toBeDefined();
    expect(dark.bgPanel).not.toBe(light.bgPanel);
  });

  it('says so when the library has no SVG of its name', async () => {
    await mount('SvgNoSuchThing');
    expect(container!.textContent).toContain(
      'The design library has no SVG named SvgNoSuchThing.',
    );
  });

  it('changes its SVG through the picker, searched', async () => {
    const editor = await mount('SvgDeckArtifact');
    const change = container!.querySelector<HTMLButtonElement>(
      '[data-design-svg-change]',
    );
    expect(change).not.toBeNull();
    await act(async () => change!.click());
    await settle();
    const options = () =>
      Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '[data-design-svg-option]',
        ),
      ).map(option => option.getAttribute('data-design-svg-option'));
    expect(options()).toEqual(['SvgDeckArtifact', 'SvgAgentsHero']);

    const search = document.querySelector<HTMLInputElement>(
      '[data-design-svg-picker] input',
    )!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!;
      set.call(search, 'agents');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(options()).toEqual(['SvgAgentsHero']);

    await act(async () =>
      document
        .querySelector<HTMLButtonElement>(
          '[data-design-svg-option=SvgAgentsHero]',
        )!
        .click(),
    );
    editor.getEditorState().read(() => {
      expect($nodesOfType(DesignSvgNode)[0].getName()).toBe('SvgAgentsHero');
    });
  });

  it('has no Change button where the document is read only', async () => {
    await mount('SvgDeckArtifact', { editable: false });
    expect(container!.querySelector('[data-design-svg-change]')).toBeNull();
    expect(container!.querySelector('[data-drawn=SvgDeckArtifact]')).not.toBeNull();
  });
});
