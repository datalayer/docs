/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A document embedded in another page: the package's `Editor` in a framed
 * card, started from a Lexical editor state (the starter document, the full
 * example, when none is given), its code cells run by a kernel in the
 * browser. Nothing is saved: a reader may try it, and the page keeps the
 * document it was given.
 *
 * The editor is loaded on first use, so a host importing the embed does not
 * pull Lexical, the Jupyter stack and Excalidraw until it shows one.
 *
 * @module embed/DocumentEmbed
 */

import type { JSX } from 'react';
import { Suspense, lazy, useMemo } from 'react';
import { Card, Box } from '@datalayer/primer-addons';
import { LexicalProvider } from '../context/LexicalContext';
import { starterContent, type DocContent } from '../plugin/store';

const Editor = lazy(() => import('../editor/Editor'));

export type DocumentEmbedProps = {
  /** The Lexical editor state to show; the starter document when absent. */
  content?: DocContent;
  /** The title the starter document is given (its first heading). */
  title?: string;
  /** How tall the editor's scrolling area is, in CSS. */
  height?: string;
  /** Run code cells in the browser (Pyodide). */
  browserKernel?: boolean;
};

/** A placeholder of the editor's size while it loads. */
const Loading = ({ height }: { height: string }): JSX.Element => (
  <Box
    aria-busy="true"
    aria-label="Loading the document"
    sx={{
      height,
      borderRadius: 2,
      bg: 'neutral.subtle',
      '@keyframes docs-embed-pulse': {
        '0%, 100%': { opacity: 1 },
        '50%': { opacity: 0.5 },
      },
      animation: 'docs-embed-pulse 1.6s ease-in-out infinite',
    }}
  />
);

export const DocumentEmbed = ({
  content,
  title = 'A live document',
  height = '640px',
  browserKernel = true,
}: DocumentEmbedProps): JSX.Element => {
  const state = useMemo(
    () => JSON.stringify(content ?? starterContent(title)),
    [content, title],
  );
  return (
    <Card
      border
      shadow="none"
      variant="default"
      sx={{ p: 0, overflow: 'hidden' }}
    >
      <Box
        sx={{
          '& .editor-scroller': { height, overflowY: 'auto' },
        }}
      >
        <LexicalProvider>
          <Suspense fallback={<Loading height={height} />}>
            <Editor initialEditorState={state} lite={browserKernel} />
          </Suspense>
        </LexicalProvider>
      </Box>
    </Card>
  );
};

export default DocumentEmbed;
