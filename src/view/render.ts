/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A document's blocks (Lexical JSON, as the room holds them) drawn as
 * elements, for the page of `document_show`.
 *
 * Nothing here parses markup: every text of the document is written as a
 * text node, and an address is kept only where it is one a page may hold (a
 * link the host is asked to open, a picture written in the document). So
 * what a document says cannot become an element, a script or a request.
 *
 * Drawn: paragraphs, headings, quotes, lists and check lists, code, tables,
 * links, rules, collapsible sections, columns, the source of an equation and
 * of a Jupyter cell with its text and picture outputs. A block the page has
 * no drawing for (an Excalidraw drawing, a video, an embedded deck or
 * spreadsheet) is named where it stands.
 *
 * @module view/render
 */

/** A node of a Lexical document, as JSON. */
export type LexicalNode = {
  type?: string;
  children?: LexicalNode[];
  [key: string]: unknown;
};

const BOLD = 1;
const ITALIC = 2;
const STRIKETHROUGH = 4;
const UNDERLINE = 8;
const CODE = 16;
const SUBSCRIPT = 32;
const SUPERSCRIPT = 64;
const HIGHLIGHT = 128;

/** A colour as a document's text style may say it: a name, a hex, an rgb() or hsl(). */
const COLOUR = /^(#[0-9a-f]{3,8}|[a-z]{3,30}|(rgb|hsl)a?\([\d\s.,%/]+\))$/i;
/** An address the host may be asked to open. */
const LINK = /^(https?:|mailto:)/i;
/** A picture written in the document itself. */
const PICTURE = /^data:image\/(png|jpeg|gif|webp|avif);base64,[a-z0-9+/=\s]+$/i;

const ALIGNMENTS = new Set(['left', 'center', 'right', 'justify', 'start', 'end']);

/** What stands for a block the page does not draw. */
const NAMES: Record<string, string> = {
  excalidraw: 'A drawing',
  youtube: 'A video',
  video: 'A video',
  deck: 'A deck',
  spreadsheet: 'A spreadsheet',
  'design-svg': 'An illustration',
  counter: 'A counter',
  'execution-tree': 'An execution tree',
  'report-evidence': 'A piece of evidence',
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  if (className) {
    made.className = className;
  }
  if (text != null) {
    made.textContent = text;
  }
  return made;
};

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const childrenOf = (node: LexicalNode): LexicalNode[] => (Array.isArray(node.children) ? node.children : []);

/** The plain text of a node. */
export const plain = (node: LexicalNode): string => {
  if (node.type === 'linebreak') {
    return '\n';
  }
  if (node.type === 'tab') {
    return '\t';
  }
  if (typeof node.text === 'string') {
    return node.text;
  }
  return childrenOf(node).map(plain).join('');
};

/** A notice where a block is not drawn. */
const notice = (said: string): HTMLElement => el('p', 'dla-doc-notice', said);

/** The colours a text's style asks for, where they are colours. */
const colours = (style: string, onto: HTMLElement): void => {
  for (const declaration of style.split(';')) {
    const at = declaration.indexOf(':');
    if (at < 0) {
      continue;
    }
    const property = declaration.slice(0, at).trim().toLowerCase();
    const value = declaration.slice(at + 1).trim();
    if (!COLOUR.test(value)) {
      continue;
    }
    if (property === 'color') {
      onto.style.color = value;
    } else if (property === 'background-color') {
      onto.style.backgroundColor = value;
    }
  }
};

const formatted = (node: LexicalNode): Node => {
  const said = document.createTextNode(text(node.text));
  const format = typeof node.format === 'number' ? node.format : 0;
  const style = text(node.style);
  if (!format && !style) {
    return said;
  }
  let inner: Node = said;
  const wrap = (tag: keyof HTMLElementTagNameMap): void => {
    const outer = el(tag);
    outer.append(inner);
    inner = outer;
  };
  if (format & CODE) wrap('code');
  if (format & BOLD) wrap('strong');
  if (format & ITALIC) wrap('em');
  if (format & STRIKETHROUGH) wrap('s');
  if (format & UNDERLINE) wrap('u');
  if (format & SUBSCRIPT) wrap('sub');
  if (format & SUPERSCRIPT) wrap('sup');
  if (format & HIGHLIGHT) wrap('mark');
  if (style) {
    if (inner === said) wrap('span');
    colours(style, inner as unknown as HTMLElement);
  }
  return inner;
};

const inlineChildren = (node: LexicalNode, into: HTMLElement): void => {
  for (const child of childrenOf(node)) {
    into.append(drawInline(child));
  }
};

const drawInline = (node: LexicalNode): Node => {
  switch (node.type) {
    case 'text':
    case 'code-highlight':
    case 'jupyter-input-highlight':
    case 'hashtag':
      return formatted(node);
    case 'linebreak':
      return el('br');
    case 'tab':
      return document.createTextNode('\t');
    case 'link':
    case 'autolink': {
      const url = text(node.url);
      // An address that is no link is drawn as its text.
      const link = LINK.test(url) ? el('a') : el('span');
      if (link instanceof HTMLAnchorElement) {
        link.href = url;
        link.rel = 'noreferrer noopener';
      }
      inlineChildren(node, link);
      return link;
    }
    case 'mark': {
      const mark = el('span');
      inlineChildren(node, mark);
      return mark;
    }
    case 'equation':
      return el('code', 'dla-doc-equation', text(node.equation));
    case 'image':
      return picture(text(node.src), text(node.altText));
    default:
      // A block met among inline nodes, or a node the page does not know: its drawing as a block.
      return drawBlock(node);
  }
};

const picture = (src: string, alt: string): HTMLElement => {
  if (!PICTURE.test(src)) {
    return el('span', 'dla-doc-notice', alt ? `A picture (${alt}) kept at an address: it is shown in the document's own page.` : "A picture kept at an address: it is shown in the document's own page.");
  }
  const image = el('img', 'dla-doc-picture');
  image.src = src;
  image.alt = alt;
  return image;
};

const aligned = <T extends HTMLElement>(node: LexicalNode, block: T): T => {
  const format = text(node.format);
  if (ALIGNMENTS.has(format)) {
    block.style.textAlign = format;
  }
  const indent = typeof node.indent === 'number' ? Math.min(Math.max(node.indent, 0), 10) : 0;
  if (indent) {
    block.style.paddingInlineStart = `${indent * 24}px`;
  }
  return block;
};

const code = (source: string, label: string): HTMLElement => {
  const figure = el('figure', 'dla-doc-code');
  if (label) {
    figure.append(el('figcaption', 'dla-dim', label));
  }
  const pre = el('pre');
  pre.append(el('code', undefined, source));
  figure.append(pre);
  return figure;
};

/** The outputs of a Jupyter cell the page draws: text, and a picture written in the output. */
const outputs = (node: LexicalNode): HTMLElement => {
  const box = el('div', 'dla-doc-outputs');
  for (const output of Array.isArray(node.outputs) ? (node.outputs as Record<string, unknown>[]) : []) {
    const joined = (value: unknown): string => (Array.isArray(value) ? value.join('') : text(value));
    if (output.output_type === 'stream') {
      box.append(el('pre', undefined, joined(output.text)));
    } else if (output.output_type === 'error') {
      box.append(el('pre', 'dla-doc-error', `${text(output.ename)}: ${text(output.evalue)}`));
    } else if (output.data && typeof output.data === 'object') {
      const data = output.data as Record<string, unknown>;
      const png = joined(data['image/png']).replace(/\s/g, '');
      if (png) {
        box.append(picture(`data:image/png;base64,${png}`, 'Output'));
      } else if (data['text/plain'] != null) {
        box.append(el('pre', undefined, joined(data['text/plain'])));
      } else {
        box.append(notice("An output is shown in the document's own page."));
      }
    }
  }
  return box;
};

const drawBlock = (node: LexicalNode): HTMLElement => {
  switch (node.type) {
    case 'paragraph': {
      const paragraph = aligned(node, el('p'));
      inlineChildren(node, paragraph);
      return paragraph;
    }
    case 'heading': {
      const tag = /^h[1-6]$/.test(text(node.tag)) ? (text(node.tag) as 'h1') : 'h2';
      const heading = aligned(node, el(tag));
      inlineChildren(node, heading);
      return heading;
    }
    case 'quote': {
      const quote = aligned(node, el('blockquote'));
      inlineChildren(node, quote);
      return quote;
    }
    case 'list': {
      const checks = node.listType === 'check';
      const list = el(node.listType === 'number' ? 'ol' : 'ul', checks ? 'dla-doc-checks' : undefined);
      if (list instanceof HTMLOListElement && typeof node.start === 'number' && node.start > 1) {
        list.start = node.start;
      }
      for (const item of childrenOf(node)) {
        const line = el('li');
        if (checks) {
          const box = el('input');
          box.type = 'checkbox';
          box.checked = item.checked === true;
          box.disabled = true;
          line.append(box);
        }
        inlineChildren(item, line);
        list.append(line);
      }
      return list;
    }
    case 'code':
      return code(plain(node), text(node.language));
    case 'jupyter-input':
      return code(plain(node), `Jupyter cell${node.language ? ` (${text(node.language)})` : ''}`);
    case 'jupyter-output':
      return outputs(node);
    case 'horizontalrule':
      return el('hr');
    case 'table': {
      const scroll = el('div', 'dla-doc-table');
      const table = el('table');
      for (const row of childrenOf(node)) {
        const line = el('tr');
        for (const cell of childrenOf(row)) {
          const box = el(typeof cell.headerState === 'number' && cell.headerState > 0 ? 'th' : 'td');
          if (typeof cell.colSpan === 'number' && cell.colSpan > 1) box.colSpan = Math.min(cell.colSpan, 100);
          if (typeof cell.rowSpan === 'number' && cell.rowSpan > 1) box.rowSpan = Math.min(cell.rowSpan, 1000);
          if (COLOUR.test(text(cell.backgroundColor))) box.style.backgroundColor = text(cell.backgroundColor);
          for (const child of childrenOf(cell)) {
            box.append(drawBlock(child));
          }
          line.append(box);
        }
        table.append(line);
      }
      scroll.append(table);
      return scroll;
    }
    case 'collapsible-container': {
      const details = el('details');
      details.open = node.open !== false;
      for (const child of childrenOf(node)) {
        if (child.type === 'collapsible-title') {
          const summary = el('summary');
          inlineChildren(child, summary);
          details.append(summary);
        } else {
          for (const inside of childrenOf(child)) {
            details.append(drawBlock(inside));
          }
        }
      }
      return details;
    }
    case 'layout-container': {
      const columns = el('div', 'dla-doc-columns');
      for (const item of childrenOf(node)) {
        const column = el('div');
        for (const inside of childrenOf(item)) {
          column.append(drawBlock(inside));
        }
        columns.append(column);
      }
      return columns;
    }
    case 'image': {
      const figure = el('figure');
      figure.append(picture(text(node.src), text(node.altText)));
      return figure;
    }
    case 'equation':
      return code(text(node.equation), 'Equation');
    default: {
      const named = NAMES[text(node.type)];
      if (named) {
        return notice(`${named} is shown in the document's own page.`);
      }
      // A node the page does not know: its text, in a paragraph, or its place.
      const said = plain(node);
      if (!said) {
        return notice("A block of the document is shown in its own page.");
      }
      const paragraph = el('p');
      if (childrenOf(node).length) {
        inlineChildren(node, paragraph);
      } else {
        paragraph.textContent = said;
      }
      return paragraph;
    }
  }
};

/** The blocks of a document, drawn in `into`, in place of what it held. */
export const drawBlocks = (into: HTMLElement, blocks: readonly LexicalNode[]): void => {
  into.replaceChildren(...blocks.map(drawBlock));
};
