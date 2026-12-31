/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The drawing of a document's page (`ui://datalayer-docs/view.html`): what
 * `scripts/view.mjs` bundles into `datalayer_docs/view/view.js`, the one
 * script the page runs beside the frame's own. No editor and no framework:
 * the blocks `document_show` answered, drawn as elements (`render.ts`).
 *
 * @module view
 */

import type { DatalayerView, ViewHost } from './host';
import { drawBlocks, type LexicalNode } from './render';

/** What `document_show` answers, for this page. */
export type DocumentShownData = {
  /** The blocks of the run, as Lexical JSON. */
  blocks: LexicalNode[];
  /** Where the run starts in the document, from 0. */
  offset: number;
  total_blocks: number;
  query: { room_id: string; offset?: number; limit?: number };
};

const button = (label: string, disabled: boolean, press: () => void): HTMLButtonElement => {
  const made = document.createElement('button');
  made.type = 'button';
  made.textContent = label;
  made.disabled = disabled;
  made.addEventListener('click', press);
  return made;
};

const render = (root: HTMLElement, data: DocumentShownData, host: ViewHost): void => {
  const { blocks, offset, total_blocks: total } = data;
  const limit = data.query.limit ?? Math.max(blocks.length, 1);
  const bar = document.createElement('div');
  bar.className = 'dla-bar';
  const title = document.createElement('h1');
  title.textContent = 'Document';
  const range = document.createElement('span');
  range.className = 'dla-dim';
  range.textContent =
    blocks.length === total
      ? `${total} block${total === 1 ? '' : 's'}`
      : `Blocks ${offset + 1} to ${offset + blocks.length} of ${total}`;
  const grow = document.createElement('span');
  grow.className = 'dla-grow';
  bar.append(title, grow, range);
  if (host.calls) {
    const off = host.busy;
    if (blocks.length !== total) {
      bar.append(
        button('Previous', off || offset <= 0, () => void host.show({ offset: Math.max(0, offset - limit) })),
        button('Next', off || offset + blocks.length >= total, () => void host.show({ offset: offset + limit })),
      );
    }
    bar.append(button('Refresh', off, () => void host.show()));
  }
  const body = document.createElement('article');
  body.className = 'dla-doc';
  drawBlocks(body, blocks);
  root.replaceChildren(bar, body);
};

const view: DatalayerView<DocumentShownData> = { render };

window.datalayerView = view as DatalayerView<never>;
