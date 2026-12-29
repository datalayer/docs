/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A report's evidence, in every host's document.
 *
 * The bundle every host builds on carries the evidence node under the type
 * the rooms already hold, so a report opens in the web, desktop and VS Code
 * editors alike. Adding an output keeps where it came from, through a save
 * and a reload; a generated report's marked blocks refuse edits while the
 * narrative beside them stays editable, and the page takes them out of its
 * editable content, also when a block is marked or added after the editor
 * is drawn. "Open source cell" is the host's: shown only where the host
 * says where it goes.
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import {
  buildEditorFromExtensions,
  type LexicalEditorWithDispose,
} from '@lexical/extension';
import { RichTextExtension } from '@lexical/rich-text';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $setState,
  COMMAND_PRIORITY_HIGH,
  CONTROLLED_TEXT_INSERTION_COMMAND,
  DELETE_CHARACTER_COMMAND,
  FORMAT_TEXT_COMMAND,
  INSERT_PARAGRAPH_COMMAND,
  REMOVE_TEXT_COMMAND,
  defineExtension,
  type AnyLexicalExtension,
  type ElementNode,
  type LexicalCommand,
  type LexicalEditor,
  type TextNode,
} from 'lexical';

// The drawing modal is a browser-only Excalidraw surface; nothing here opens it.
jest.mock('../../components/ExcalidrawModal', () => ({
  __esModule: true,
  default: () => null,
}));
// The notebook stack behind the Jupyter nodes is only reached when they
// render, which nothing here does.
jest.mock('@datalayer/jupyter-react', () => ({ __esModule: true }));

import { JupyterLexicalExtension } from '../JupyterLexicalExtension';
import {
  ADD_EVIDENCE_TO_REPORT_COMMAND,
  ReportEvidenceExtension,
  evidenceProvenance,
} from '../ReportEvidenceExtension';
import { $isEvidence, evidenceState } from '../ReportEvidenceLock';
import {
  $isReportEvidenceNode,
  PROVENANCE_FIELDS,
  ReportEvidence,
  ReportEvidenceNode,
  type EvidencePayload,
} from '../../nodes/ReportEvidenceNode';
import { OrchestrationRenderersContext } from '../../context/OrchestrationRenderersContext';

const editors: LexicalEditorWithDispose[] = [];

afterEach(() => {
  while (editors.length > 0) {
    editors.pop()!.dispose();
  }
});

const Report = defineExtension({
  name: '[test-report]',
  dependencies: [RichTextExtension, ReportEvidenceExtension],
});

/** A report editor drawn in a page, with `state` as its document. */
function report(state?: unknown): LexicalEditorWithDispose {
  const editor = buildEditorFromExtensions(Report);
  editors.push(editor);
  editor.setRootElement(document.createElement('div'));
  if (state !== undefined) {
    editor.setEditorState(editor.parseEditorState(JSON.stringify(state)));
  }
  return editor;
}

/** The extension and all it depends on, by name. */
function extensionNames(extension: AnyLexicalExtension): Set<string> {
  const names = new Set<string>();
  const visit = (candidate: unknown) => {
    const ext = (
      Array.isArray(candidate) ? candidate[0] : candidate
    ) as AnyLexicalExtension;
    if (names.has(ext.name)) {
      return;
    }
    names.add(ext.name);
    for (const dep of ext.dependencies ?? []) {
      visit(dep);
    }
  };
  visit(extension);
  return names;
}

const provenance = evidenceProvenance(
  {
    launch_uid: 'launch-128',
    run_uid: 'run-1',
    case_id: 'duplicate-customers',
    notebook_uid: 'nb-investigation',
    cell_id: 'cell-7',
    notebook_version_uid: 'ver-3',
    dataset_revision_uid: 'rev-7',
    author_uid: 'user-1',
    investigation_uid: 'inv-1',
  },
  () => '2026-09-09T12:00:00.000Z',
);

const payload: EvidencePayload = {
  source: 'df.duplicated(subset=["customer_id"]).sum()',
  outputs: [{ output_type: 'execute_result', data: { 'text/plain': '157' } }],
  provenance,
  caption: 'the duplicates',
};

describe('the bundle every host builds on', () => {
  it('registers the evidence node under the type the rooms carry', () => {
    expect(extensionNames(JupyterLexicalExtension)).toContain(
      ReportEvidenceExtension.name,
    );
    const nodes = ReportEvidenceExtension.nodes;
    const types = ((typeof nodes === 'function' ? nodes() : nodes) ?? []).map(
      node => (typeof node === 'function' ? node.getType() : null),
    );
    expect(types).toEqual(['report-evidence']);
  });

  it('reads a room document that holds evidence', () => {
    const editor = report();
    editor.dispatchCommand(ADD_EVIDENCE_TO_REPORT_COMMAND, payload);
    // `editor.read` commits what the command queued before reading.
    const saved = editor.read(() =>
      JSON.stringify(editor.getEditorState().toJSON()),
    );
    expect(saved).toContain('"type":"report-evidence"');
    expect(
      report(JSON.parse(saved)).read(() =>
        $isReportEvidenceNode($getRoot().getLastChild()),
      ),
    ).toBe(true);
  });
});

describe('adding an output to the report', () => {
  it('stores every provenance field on the node', () => {
    const editor = report();
    expect(
      editor.dispatchCommand(ADD_EVIDENCE_TO_REPORT_COMMAND, payload),
    ).toBe(true);
    const stored = editor.read(() =>
      $getRoot().getLastChild()?.exportJSON(),
    ) as unknown as Record<string, unknown>;
    expect(stored.type).toBe('report-evidence');
    expect(stored.source).toBe(payload.source);
    expect(stored.outputs).toEqual(payload.outputs);
    expect(stored.caption).toBe('the duplicates');
    const kept = stored.provenance as Record<string, string>;
    for (const field of PROVENANCE_FIELDS) {
      expect(kept[field]).toBe(provenance[field]);
    }
    expect(kept.investigation_uid).toBe('inv-1');
  });

  it('comes back the same after a reload, with its node state', () => {
    const editor = report();
    editor.dispatchCommand(ADD_EVIDENCE_TO_REPORT_COMMAND, payload);
    editor.update(
      () => {
        $setState($getRoot().getLastChild()!, evidenceState, {
          launch: 'launch-128',
        });
      },
      { discrete: true },
    );
    const reloaded = report(editor.getEditorState().toJSON());
    reloaded.read(() => {
      const node = $getRoot().getLastChild();
      expect($isReportEvidenceNode(node)).toBe(true);
      expect(
        $isReportEvidenceNode(node) ? node.getPayload().provenance : null,
      ).toEqual(provenance);
      expect($isEvidence(node)).toBe(true);
    });
  });

  it('is a block, so the root takes it', () => {
    const editor = report();
    editor.update(
      () => {
        expect(new ReportEvidenceNode(payload).isInline()).toBe(false);
      },
      { discrete: true },
    );
  });
});

const PROVENANCE = { evalset: 'evalset-1', launch: 'launch-128' };
const text = (words: string) => ({
  detail: 0,
  format: 0,
  mode: 'normal',
  style: '',
  text: words,
  type: 'text',
  version: 1,
});
const block = (
  type: string,
  words: string,
  extra: Record<string, unknown> = {},
) => ({
  children: [text(words)],
  direction: 'ltr',
  format: '',
  indent: 0,
  type,
  version: 1,
  ...extra,
});
const GENERATED = {
  root: {
    children: [
      block('heading', 'Overview and rankings', {
        tag: 'h2',
        $: { evidence: PROVENANCE },
      }),
      block('paragraph', 'Our reading: it regressed on duplicates.', {
        textFormat: 0,
        textStyle: '',
      }),
      block('paragraph', 'Pass rate 92%', {
        textFormat: 0,
        textStyle: '',
        $: { evidence: PROVENANCE },
      }),
    ],
    direction: 'ltr',
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
};

const texts = (editor: LexicalEditor) =>
  editor.read(() =>
    $getRoot()
      .getChildren()
      .map(child => child.getTextContent()),
  );

const caretIn = (editor: LexicalEditor, index: number, offset: number) =>
  editor.update(
    () => {
      const leaf = $getRoot()
        .getChildAtIndex<ElementNode>(index)!
        .getFirstDescendant() as TextNode;
      const at = offset < 0 ? leaf.getTextContentSize() : offset;
      leaf.select(at, at);
    },
    { discrete: true },
  );

const rangeIn = (
  editor: LexicalEditor,
  index: number,
  from: number,
  to: number,
) =>
  editor.update(
    () => {
      (
        $getRoot()
          .getChildAtIndex<ElementNode>(index)!
          .getFirstDescendant() as TextNode
      ).select(from, to);
    },
    { discrete: true },
  );

/** Whether a command got past the lock to the editor's own handling. */
const probe = <T,>(editor: LexicalEditor, command: LexicalCommand<T>): T[] => {
  const reached: T[] = [];
  editor.registerCommand(
    command,
    value => {
      reached.push(value);
      return false;
    },
    COMMAND_PRIORITY_HIGH,
  );
  return reached;
};

const locks = (editor: LexicalEditor) =>
  Array.from(editor.getRootElement()!.children).map(element =>
    element.getAttribute('data-evidence-locked'),
  );

describe('a generated report', () => {
  it('refuses typing, deleting, formatting and a new paragraph in evidence', () => {
    const editor = report(GENERATED);
    const before = texts(editor);
    const deletions = probe(editor, DELETE_CHARACTER_COMMAND);
    caretIn(editor, 0, 3);
    editor.dispatchCommand(CONTROLLED_TEXT_INSERTION_COMMAND, 'x');
    editor.dispatchCommand(INSERT_PARAGRAPH_COMMAND, undefined);
    editor.dispatchCommand(DELETE_CHARACTER_COMMAND, true);
    rangeIn(editor, 0, 0, 8);
    editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold');
    editor.dispatchCommand(REMOVE_TEXT_COMMAND, null);
    expect(texts(editor)).toEqual(before);
    expect(deletions).toEqual([]);
  });

  it('leaves the narrative beside it editable, without swallowing the evidence', () => {
    const editor = report(GENERATED);
    const deletions = probe(editor, DELETE_CHARACTER_COMMAND);
    caretIn(editor, 1, 0);
    editor.dispatchCommand(DELETE_CHARACTER_COMMAND, true);
    caretIn(editor, 1, -1);
    editor.dispatchCommand(DELETE_CHARACTER_COMMAND, false);
    expect(deletions).toEqual([]);
    caretIn(editor, 1, 0);
    editor.dispatchCommand(CONTROLLED_TEXT_INSERTION_COMMAND, 'Draft: ');
    expect(texts(editor)[1]).toBe(
      'Draft: Our reading: it regressed on duplicates.',
    );
  });

  it('takes its blocks out of the editable page, also blocks marked or added later', () => {
    const editor = report(GENERATED);
    expect(locks(editor)).toEqual(['true', null, 'true']);
    expect(
      editor.getRootElement()!.children[0].getAttribute('contenteditable'),
    ).toBe('false');
    // A block that arrives marked, as one from the room does.
    editor.update(
      () => {
        const added = $createParagraphNode().append($createTextNode('Added'));
        $setState(added, evidenceState, PROVENANCE);
        $getRoot().append(added);
      },
      { discrete: true },
    );
    expect(locks(editor)).toEqual(['true', null, 'true', 'true']);
    // The narrative marked, then the heading's mark taken off.
    editor.update(
      () => {
        $setState($getRoot().getChildAtIndex(1)!, evidenceState, PROVENANCE);
        $setState($getRoot().getChildAtIndex(0)!, evidenceState, null);
      },
      { discrete: true },
    );
    expect(locks(editor)).toEqual([null, 'true', 'true', 'true']);
    expect(
      editor.getRootElement()!.children[0].hasAttribute('contenteditable'),
    ).toBe(false);
  });

  it('is locked once the editor gets its page', () => {
    const editor = buildEditorFromExtensions(Report);
    editors.push(editor);
    editor.setEditorState(editor.parseEditorState(JSON.stringify(GENERATED)));
    editor.setRootElement(document.createElement('div'));
    expect(locks(editor)).toEqual(['true', null, 'true']);
  });
});

describe('"Open source cell"', () => {
  const render = (sourceCellHref?: (p: typeof provenance) => string) => {
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => {
      root.render(
        <OrchestrationRenderersContext.Provider value={{ sourceCellHref }}>
          <ReportEvidence payload={payload} />
        </OrchestrationRenderersContext.Provider>,
      );
    });
    const link = container.querySelector('[data-open-source-cell]');
    act(() => root.unmount());
    return link;
  };

  it('goes where the host says', () => {
    const link = render(p => `/cells/${p.cell_id}`);
    expect(link?.getAttribute('href')).toBe('/cells/cell-7');
  });

  it('is not shown by a host that has no route to the cell', () => {
    expect(render()).toBeNull();
  });
});
