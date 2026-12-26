/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The design SVG picker as the `/` menu and the Insert menu open it: the
 * picker and the illustrations are fetched when it is first opened, not with
 * the editor.
 *
 * @module components/InsertDesignSvgDialog
 */

import type { JSX } from 'react';
import { Suspense, lazy } from 'react';
import type { LexicalEditor } from 'lexical';
import { Spinner } from '@primer/react';

const Dialog = lazy(() => import('./DesignSvgPicker'));

export function InsertDesignSvgDialog(props: {
  activeEditor: LexicalEditor;
  onClose: () => void;
}): JSX.Element {
  return (
    <Suspense fallback={<Spinner size="medium" />}>
      <Dialog {...props} />
    </Suspense>
  );
}

/** What the insert menus call it. */
export const DESIGN_SVG_BLOCK_TITLE = 'Design SVG';
