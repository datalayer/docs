/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The deck block, headless.
 *
 * What a document holding it keeps and gives back: the insert command
 * answers, and the block survives a trip through JSON and through HTML.
 * Drawing it — Reveal — is the browser's, and not tested here.
 */

import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  buildEditorFromExtensions,
  type LexicalEditorWithDispose,
} from '@lexical/extension';
import { $generateNodesFromDOM } from '@lexical/html';
import { RichTextExtension } from '@lexical/rich-text';
import {
  $createParagraphNode,
  $getRoot,
  $insertNodes,
  $nodesOfType,
  defineExtension,
  type AnyLexicalExtension,
} from 'lexical';

// As in extensions.test: the notebook stack and the drawing modal are only
// reached when their blocks render, which nothing here does.
jest.mock('../../components/ExcalidrawModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@datalayer/jupyter-react', () => ({ __esModule: true }));

import { DeckExtension, INSERT_DECK_COMMAND } from '../DeckExtension';
import { JupyterLexicalExtension } from '../JupyterLexicalExtension';
import { $createDeckNode, DeckNode, newDeckSpec } from '../../nodes/DeckNode';

const editors: LexicalEditorWithDispose[] = [];

function build(extension: AnyLexicalExtension): LexicalEditorWithDispose {
  const editor = buildEditorFromExtensions(extension);
  editors.push(editor);
  return editor;
}

/** Let the updates a command queued commit. */
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

afterEach(() => {
  while (editors.length > 0) {
    editors.pop()!.dispose();
  }
});

const Blocks = defineExtension({
  name: '[test-blocks]',
  dependencies: [RichTextExtension, DeckExtension],
});

/** An editor with an empty paragraph selected, ready for an insert. */
function editorWithCaret(): LexicalEditorWithDispose {
  const editor = build(Blocks);
  editor.update(
    () => {
      const paragraph = $createParagraphNode();
      $getRoot().append(paragraph);
      paragraph.select();
    },
    { discrete: true },
  );
  return editor;
}

describe('the insert commands', () => {
  it('insert a deck of one slide', async () => {
    const editor = editorWithCaret();
    expect(editor.dispatchCommand(INSERT_DECK_COMMAND, undefined)).toBe(true);
    await settle();

    editor.getEditorState().read(() => {
      const decks = $nodesOfType(DeckNode);
      expect(decks).toHaveLength(1);
      expect(decks[0].getSpec()).toEqual(newDeckSpec());
      expect(decks[0].getSpec().slides).toHaveLength(1);
    });
  });

  it('insert the deck they are given', async () => {
    const editor = editorWithCaret();
    const spec = {
      deck: { title: 'Pitch', template: 'datalayer' },
      slides: [
        { type: 'title' as const, title: 'Pitch' },
        { type: 'statement' as const, statement: 'One idea.' },
      ],
    };
    editor.dispatchCommand(INSERT_DECK_COMMAND, spec);
    await settle();
    editor.getEditorState().read(() => {
      expect($nodesOfType(DeckNode)[0].getSpec()).toEqual(spec);
    });
  });
});

describe('a document holding the blocks', () => {
  it('gives them back from its JSON', () => {
    const spec = newDeckSpec();
    spec.deck.title = 'Kept';
    const editor = build(Blocks);
    editor.update(
      () => {
        $getRoot().append($createDeckNode(spec));
      },
      { discrete: true },
    );
    const json = JSON.stringify(editor.getEditorState().toJSON());

    const other = build(Blocks);
    other.setEditorState(other.parseEditorState(json));
    other.getEditorState().read(() => {
      expect($nodesOfType(DeckNode)[0].getSpec()).toEqual(spec);
    });
  });

  it('writes them as HTML it can read again', () => {
    const spec = newDeckSpec();
    const editor = build(Blocks);
    let html = '';
    editor.update(
      () => {
        const deck = $createDeckNode(spec);
        $getRoot().append(deck);

        const drawn = deck.exportDOM().element as HTMLElement;
        expect(drawn.textContent).toBe(spec.deck.title);
        html = drawn.outerHTML;
      },
      { discrete: true },
    );

    const other = build(Blocks);
    other.update(
      () => {
        const dom = new DOMParser().parseFromString(html, 'text/html');
        $getRoot().clear();
        $getRoot().select();
        $insertNodes($generateNodesFromDOM(other, dom));
      },
      { discrete: true },
    );
    other.getEditorState().read(() => {
      expect($nodesOfType(DeckNode)[0].getSpec()).toEqual(spec);
    });
  });
});

/** The node types an extension brings, with everything it depends on. */
function nodeTypesOf(extension: AnyLexicalExtension): Set<string> {
  const seen = new Set<string>();
  const types = new Set<string>();
  const visit = (candidate: unknown) => {
    const ext = (
      Array.isArray(candidate) ? candidate[0] : candidate
    ) as AnyLexicalExtension;
    if (seen.has(ext.name)) {
      return;
    }
    seen.add(ext.name);
    const nodes = typeof ext.nodes === 'function' ? ext.nodes() : ext.nodes;
    for (const node of nodes ?? []) {
      if (typeof node === 'function') {
        types.add(node.getType());
      }
    }
    for (const dep of ext.dependencies ?? []) {
      visit(dep);
    }
  };
  visit(extension);
  return types;
}

describe('the bundled document', () => {
  // Walked rather than built: building the bundle needs a React host for
  // its plug-ins, and which nodes it brings does not.
  it('has the video, deck and design SVG blocks', () => {
    const types = nodeTypesOf(JupyterLexicalExtension);
    expect(types.has(DeckNode.getType())).toBe(true);
    expect(types.has('design-svg')).toBe(true);
    expect(types.has('video')).toBe(true);
  });
});
