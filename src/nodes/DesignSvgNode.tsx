/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * An SVG of the Datalayer design library in the document.
 *
 * The block keeps the SVG's name in the library (`SvgDeckArtifact`), the
 * name a deck's slide gives it, and draws it in the document's theme and
 * mode. The illustrations are fetched when a block is first drawn, not with
 * the editor.
 *
 * @module nodes/DesignSvgNode
 */

import type { JSX } from 'react';
import type {
  DOMConversionMap,
  DOMConversionOutput,
  DOMExportOutput,
  EditorConfig,
  ElementFormatType,
  LexicalEditor,
  LexicalNode,
  NodeKey,
  Spread,
} from 'lexical';
import {
  DecoratorBlockNode,
  type SerializedDecoratorBlockNode,
} from '@lexical/react/LexicalDecoratorBlockNode';
import { Suspense, lazy } from 'react';

const DesignSvgComponent = lazy(() => import('../components/DesignSvgComponent'));

export type SerializedDesignSvgNode = Spread<
  {
    /** The SVG's name in the design library: `SvgDeckArtifact`. */
    name: string;
    type: 'design-svg';
    version: 1;
  },
  SerializedDecoratorBlockNode
>;

function $convertDesignSvgElement(
  domNode: HTMLElement,
): DOMConversionOutput | null {
  const name = domNode.getAttribute('data-lexical-design-svg');
  return name ? { node: $createDesignSvgNode(name) } : null;
}

export class DesignSvgNode extends DecoratorBlockNode {
  __name: string;

  static getType(): string {
    return 'design-svg';
  }

  static clone(node: DesignSvgNode): DesignSvgNode {
    return new DesignSvgNode(node.__name, node.__format, node.__key);
  }

  static importJSON(serialized: SerializedDesignSvgNode): DesignSvgNode {
    const node = $createDesignSvgNode(serialized.name);
    node.setFormat(serialized.format);
    return node;
  }

  exportJSON(): SerializedDesignSvgNode {
    return {
      ...super.exportJSON(),
      type: 'design-svg',
      version: 1,
      name: this.__name,
    };
  }

  static importDOM(): DOMConversionMap | null {
    return {
      div: (domNode: HTMLElement) =>
        domNode.hasAttribute('data-lexical-design-svg')
          ? { conversion: $convertDesignSvgElement, priority: 2 }
          : null,
    };
  }

  /**
   * Outside the editor the block is its name, kept on the element so that
   * pasting it back gives the SVG again.
   */
  exportDOM(): DOMExportOutput {
    const element = document.createElement('div');
    element.setAttribute('data-lexical-design-svg', this.__name);
    const name = document.createElement('p');
    name.textContent = this.__name;
    element.appendChild(name);
    return { element };
  }

  constructor(name: string, format?: ElementFormatType, key?: NodeKey) {
    super(format, key);
    this.__name = name;
  }

  getName(): string {
    return this.getLatest().__name;
  }

  setName(name: string): void {
    this.getWritable().__name = name;
  }

  getTextContent(): string {
    return this.__name;
  }

  updateDOM(): false {
    return false;
  }

  decorate(_editor: LexicalEditor, config: EditorConfig): JSX.Element {
    const embedBlockTheme = config.theme.embedBlock || {};
    return (
      <Suspense fallback={null}>
        <DesignSvgComponent
          className={{
            base: embedBlockTheme.base || '',
            focus: embedBlockTheme.focus || '',
          }}
          format={this.__format}
          nodeKey={this.getKey()}
          name={this.__name}
        />
      </Suspense>
    );
  }

  isTopLevel(): true {
    return true;
  }
}

/** A design SVG block, drawing the library's SVG of `name`. */
export function $createDesignSvgNode(name: string): DesignSvgNode {
  return new DesignSvgNode(name);
}

export function $isDesignSvgNode(
  node: LexicalNode | null | undefined,
): node is DesignSvgNode {
  return node instanceof DesignSvgNode;
}
