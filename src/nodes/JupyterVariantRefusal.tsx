/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What a document shows for a cell whose variant the application does not
 * provide.
 *
 * A cell's `variant` is handed to jupyter-react as it is. jupyter-react
 * knows `jupyter` and the variants an application registered
 * (`registerVariant`), and refuses any other by throwing, which for a saved
 * document would be at load. So a cell asking for one is asked about here
 * first: it is kept as saved, variant and outputs, and a sentence stands in
 * its place; it does not run.
 *
 * A cell without a variant, every ordinary cell, costs one comparison.
 *
 * @module nodes/JupyterVariantRefusal
 */

import {
  DEFAULT_VARIANT,
  registeredVariants,
  type JupyterVariant,
} from '@datalayer/jupyter-react';

/**
 * The sentence for a variant this application does not provide; `undefined`
 * for one it does.
 */
export const variantRefusal = (variant?: JupyterVariant): string | undefined =>
  variant === undefined ||
  variant === DEFAULT_VARIANT ||
  registeredVariants().includes(variant)
    ? undefined
    : `This cell asks for the variant "${variant}", which this application does not provide: the cell is kept as it was saved and does not run here.`;

/** The sentence, in the cell's place. */
export const VariantRefusal = ({ message }: { message: string }) => (
  <div
    role="note"
    className="jupyter-variant-refusal"
    style={{
      padding: '8px 12px',
      border: '1px solid var(--borderColor-attention-emphasis, #9a6700)',
      borderRadius: 6,
      color: 'var(--fgColor-default, inherit)',
      background: 'var(--bgColor-attention-muted, transparent)',
    }}
  >
    {message}
  </div>
);
