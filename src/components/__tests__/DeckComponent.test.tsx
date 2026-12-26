/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The deck block's controls.
 *
 * Where the document is editable, a toggle above the deck shows the deck's
 * own controls (`DeckView` with every one of them) and hides them again;
 * what they change is written to the block. Read only there is no toggle,
 * and the deck is drawn alone. The decks package is stood in for: what is
 * tested is what the block hands it.
 *
 * In a Reactor host the block folds the components plugins contributed to
 * the decks' point (the design SVGs among them) into the decks' registry, so
 * Edit slide offers them and the slides draw them; outside one it does not
 * ask the platform.
 */

import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getRoot, $nodesOfType, type LexicalEditor } from 'lexical';
import { ThemeProvider } from '@primer/react';

type ViewProps = {
  spec: { deck: { title: string } };
  controls: readonly string[];
  onSpecChange?: (spec: unknown) => void;
  editText?: boolean;
  markControls?: boolean;
  slide?: number;
};

const views: ViewProps[] = [];

jest.mock(
  '@datalayer/decks',
  () => {
    const CONTROLS = ['thumbnails', 'present', 'template', 'layout', 'edit'];
    return {
      __esModule: true,
      DECK_CONTROLS: CONTROLS,
      DeckRenderer: ({ spec }: ViewProps) => (
        <div data-testid="renderer">{spec.deck.title}</div>
      ),
      DecksHostProvider: ({ children }: { children: unknown }) => children,
      useDeckThemeOverride: () => ({}),
      DeckView: (props: ViewProps) => {
        views.push(props);
        return <div data-testid="view">{props.spec.deck.title}</div>;
      },
    };
    // Not installed beside this package in every checkout: stood in for whole.
  },
  { virtual: true },
);

let platform: object | null = null;
let contributedReads = 0;

jest.mock(
  '@datalayer/decks/plugin',
  () => ({
    __esModule: true,
    useContributedDeckComponents: () => {
      contributedReads += 1;
    },
  }),
  { virtual: true },
);

jest.mock('@datalayer/reactor/react', () => ({
  __esModule: true,
  useOptionalReactorPlatform: () => platform,
}));

import DeckComponent from '../DeckComponent';
import { $createDeckNode, DeckNode, newDeckSpec } from '../../nodes/DeckNode';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  views.length = 0;
  platform = null;
  contributedReads = 0;
});

/** The block, for the deck node the document holds. */
function Block({ onEditor }: { onEditor: (editor: LexicalEditor) => void }) {
  const [editor] = useLexicalComposerContext();
  onEditor(editor);
  // `read` commits the initial state first.
  const key = editor.read(() => $nodesOfType(DeckNode)[0].getKey());
  return (
    <DeckComponent
      className={{ base: '', focus: '' }}
      format={null}
      nodeKey={key}
      spec={newDeckSpec()}
    />
  );
}

async function mount(editable: boolean) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  let editor: LexicalEditor | null = null;
  await act(async () => {
    root!.render(
      <ThemeProvider>
        <LexicalComposer
          initialConfig={{
            namespace: 'deck-test',
            nodes: [DeckNode],
            editable,
            onError: error => {
              throw error;
            },
            editorState: () => {
              $getRoot().append($createDeckNode(newDeckSpec()));
            },
          }}
        >
          <Block onEditor={e => (editor = e)} />
        </LexicalComposer>
      </ThemeProvider>,
    );
  });
  return editor!;
}

const toggle = () =>
  container!.querySelector<HTMLButtonElement>('[data-deck-controls-toggle]');

/** The toggle's name: Primer gives it through its tooltip. */
const toggleName = () => {
  const button = toggle();
  const label = button?.getAttribute('aria-label');
  if (label) {
    return label;
  }
  const by = button?.getAttribute('aria-labelledby');
  return by ? (document.getElementById(by)?.textContent ?? null) : null;
};

describe('the deck block', () => {
  it('shows and hides the deck’s own controls, and keeps what they change', async () => {
    const editor = await mount(true);
    expect(toggle()?.getAttribute('aria-pressed')).toBe('false');
    expect(toggleName()).toBe("Show the deck's controls");
    expect(container!.querySelector('[data-testid=renderer]')).not.toBeNull();
    expect(container!.querySelector('[data-testid=view]')).toBeNull();

    await act(async () => toggle()!.click());
    expect(toggle()?.getAttribute('aria-pressed')).toBe('true');
    expect(toggleName()).toBe("Hide the deck's controls");
    expect(container!.querySelector('[data-testid=view]')).not.toBeNull();
    expect(container!.querySelector('[data-testid=renderer]')).toBeNull();
    const view = views[views.length - 1];
    // Every control but the thumbnails, each its icon alone.
    expect(view.controls).toEqual([
      'present',
      'template',
      'layout',
      'edit',
    ]);
    expect(view.editText).toBe(true);
    expect(view.markControls).toBe(true);
    expect(view.slide).toBe(1);

    // A change made with the controls is the block's.
    const changed = {
      ...newDeckSpec(),
      deck: { title: 'Changed', template: 'datalayer' },
    };
    await act(async () => view.onSpecChange!(changed));
    editor.getEditorState().read(() => {
      expect($nodesOfType(DeckNode)[0].getSpec()).toEqual(changed);
    });

    await act(async () => toggle()!.click());
    expect(toggle()?.getAttribute('aria-pressed')).toBe('false');
    expect(container!.querySelector('[data-testid=renderer]')).not.toBeNull();
    expect(container!.querySelector('[data-testid=view]')).toBeNull();
  });

  it('has no toggle, and no controls, where the document is read only', async () => {
    await mount(false);
    expect(toggle()).toBeNull();
    expect(container!.querySelector('[data-testid=renderer]')).not.toBeNull();
    expect(views).toHaveLength(0);
  });

  it('folds the components plugins contributed into the decks, in a Reactor host', async () => {
    platform = {};
    await mount(true);
    expect(contributedReads).toBeGreaterThan(0);
    // With the controls shown too: Edit slide lists them.
    const before = contributedReads;
    await act(async () => toggle()!.click());
    expect(container!.querySelector('[data-testid=view]')).not.toBeNull();
    expect(contributedReads).toBeGreaterThan(before);
  });

  it('asks no platform for components outside a Reactor host', async () => {
    await mount(true);
    expect(contributedReads).toBe(0);
  });

  it('has no specification dialog any more', async () => {
    await mount(true);
    expect(
      container!.querySelector('[aria-label="Edit the deck\'s specification"]'),
    ).toBeNull();
  });
});
