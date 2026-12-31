/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * @jest-environment jsdom
 */

/*
 * A saved cell whose variant the application does not provide: the document
 * opens, the cell says so in a sentence, is not run, and is saved again as
 * it was.
 *
 * jupyter-react is stood in for by its seam: the variants registered, and an
 * output adapter that refuses an unregistered one by throwing, as the real
 * one does.
 */

import { createHeadlessEditor } from '@lexical/headless';
import { $getRoot, type ElementNode } from 'lexical';
import { renderToStaticMarkup } from 'react-dom/server';

const registered: string[] = [];
const executed: string[] = [];

jest.mock('@datalayer/jupyter-react', () => {
  class OutputAdapter {
    outputs: unknown[];
    kernel: unknown;
    variant?: string;
    constructor(
      _id: string,
      kernel?: unknown,
      outputs: unknown[] = [],
      _model?: unknown,
      _suppress?: boolean,
      variant?: string,
    ) {
      if (
        variant !== undefined &&
        variant !== 'jupyter' &&
        !registered.includes(variant)
      ) {
        throw new Error(`The variant "${variant}" is not registered.`);
      }
      this.kernel = kernel;
      this.outputs = outputs;
      this.variant = variant;
    }
    get outputArea() {
      return { model: { toJSON: () => this.outputs } };
    }
    setOutputs(outputs: unknown[]) {
      this.outputs = outputs;
    }
    execute(code: string) {
      executed.push(code);
    }
  }
  return {
    __esModule: true,
    DEFAULT_VARIANT: 'jupyter',
    registeredVariants: () => registered,
    OutputAdapter,
    Output: () => 'OUTPUT RENDERED',
    Cell: () => 'CELL RENDERED',
    newUuid: () => 'uuid',
  };
});
jest.mock('../../plugins/JupyterInputOutputPlugin', () => ({
  __esModule: true,
  OUTPUT_UUID_TO_CODE_UUID: new Map(),
  INPUT_UUID_TO_OUTPUT_KEY: new Map(),
  INPUT_UUID_TO_OUTPUT_UUID: new Map(),
  OUTPUT_UUID_TO_OUTPUT_KEY: new Map(),
  $jupyterInputNodeFor: () => null,
}));
jest.mock('../../plugins/JupyterCellPlugin', () => ({ __esModule: true }));

import { JupyterCellNode } from '../JupyterCellNode';
import { JupyterOutputNode } from '../JupyterOutputNode';
import { variantRefusal } from '../JupyterVariantRefusal';

const saved = (variant?: string) =>
  JSON.stringify({
    root: {
      type: 'root',
      version: 1,
      direction: null,
      format: '',
      indent: 0,
      children: [
        {
          type: 'jupyter-output',
          version: 1,
          source: 'total',
          outputs: [{ output_type: 'stream', name: 'stdout', text: '30' }],
          jupyterInputNodeUuid: 'in',
          jupyterOutputNodeUuid: 'out',
          ...(variant ? { variant } : {}),
        },
        {
          // The single-node cell is inline: it lives in a paragraph.
          type: 'paragraph',
          version: 1,
          direction: null,
          format: '',
          indent: 0,
          textFormat: 0,
          textStyle: '',
          children: [
            {
              type: 'jupyter-cell',
              version: 1,
              code: 'total',
              outputs: [],
              loading: '',
              autoStart: false,
              data: '[]',
              ...(variant ? { variant } : {}),
            },
          ],
        },
      ],
    },
  });

const open = (variant?: string) => {
  const editor = createHeadlessEditor({
    nodes: [JupyterOutputNode, JupyterCellNode],
    onError: error => {
      throw error;
    },
  });
  editor.setEditorState(editor.parseEditorState(saved(variant)));
  const [output, cell] = editor.getEditorState().read(() => {
    const [first, paragraph] = $getRoot().getChildren();
    return [first, (paragraph as ElementNode).getFirstChild()];
  }) as [JupyterOutputNode, JupyterCellNode];
  const shown = (node: JupyterOutputNode | JupyterCellNode) =>
    editor
      .getEditorState()
      .read(() =>
        renderToStaticMarkup((node as any).decorate(editor, {} as any)),
      );
  return { editor, output, cell, shown };
};

beforeEach(() => {
  registered.length = 0;
  executed.length = 0;
});

describe('a cell whose variant the application does not provide', () => {
  it('asks nothing for a cell without a variant, the default or a registered one', () => {
    registered.push('reactive');
    expect(variantRefusal(undefined)).toBeUndefined();
    expect(variantRefusal('jupyter')).toBeUndefined();
    expect(variantRefusal('reactive')).toBeUndefined();
    expect(variantRefusal('other')).toContain('"other"');
  });

  it('opens the document and says it in a sentence, in both cells', () => {
    const { output, cell, shown } = open('other');
    for (const node of [output, cell]) {
      const html = shown(node);
      expect(html).toContain('role="note"');
      expect(html).toContain('asks for the variant &quot;other&quot;');
      expect(html).not.toContain('OUTPUT RENDERED');
      expect(html).not.toContain('CELL RENDERED');
    }
  });

  it('does not run it, and keeps the refusal across versions', () => {
    const { editor, output } = open('other');
    editor.update(
      () => {
        output.executeCode('total');
      },
      { discrete: true },
    );
    expect(executed).toEqual([]);
    const latest = editor
      .getEditorState()
      .read(() => $getRoot().getFirstChild()) as JupyterOutputNode;
    expect(latest).not.toBe(output);
    expect(latest.__refusal).toContain('"other"');
  });

  it('saves it again as it was: variant and outputs', () => {
    const { editor } = open('other');
    const [output, paragraph] = editor.getEditorState().toJSON().root
      .children as any[];
    const [cell] = paragraph.children;
    expect(output.variant).toBe('other');
    expect(output.outputs).toEqual([
      { output_type: 'stream', name: 'stdout', text: '30' },
    ]);
    expect(cell.variant).toBe('other');
  });

  it('renders a registered variant and an ordinary cell as before', () => {
    registered.push('reactive');
    for (const variant of ['reactive', undefined]) {
      const { output, cell, shown } = open(variant);
      expect(output.__refusal).toBeUndefined();
      expect(output.__outputAdapter.variant).toBe(variant);
      expect(shown(output)).toBe('OUTPUT RENDERED');
      expect(shown(cell)).toBe('CELL RENDERED');
    }
  });
});
