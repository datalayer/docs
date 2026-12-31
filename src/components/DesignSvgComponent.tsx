/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A design SVG block, drawn: the Datalayer design library's SVG of the
 * block's name, in a 16:9 box as wide as the document, in the document's
 * theme and mode. Where the document is editable, *Change* above it opens
 * the picker, and the SVG picked replaces it.
 *
 * Loaded on demand by `DesignSvgNode`.
 *
 * @module components/DesignSvgComponent
 */

import type { JSX } from 'react';
import { Suspense, lazy } from 'react';
import type { ElementFormatType, NodeKey } from 'lexical';
import { $getNodeByKey } from 'lexical';
import { Button, Spinner, Text } from '@primer/react';
import { Box } from '@datalayer/primer-addons';
import { ArrowSwitchIcon } from '@primer/octicons-react';
import { BlockWithAlignableContents } from '@lexical/react/LexicalBlockWithAlignableContents';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { useLexicalEditable } from '@lexical/react/useLexicalEditable';
import useModal from '../hooks/useModal';
import { $isDesignSvgNode } from '../nodes/DesignSvgNode';
import { useDesignSvgs, useDocumentPalette } from './designSvgs';
import { KEPT_EVENTS, useKeptEvents } from './useKeptEvents';

const DesignSvgPicker = lazy(() =>
  import('./DesignSvgPicker').then(module => ({
    default: module.DesignSvgPicker,
  })),
);

type DesignSvgComponentProps = Readonly<{
  className: Readonly<{ base: string; focus: string }>;
  format: ElementFormatType | null;
  nodeKey: NodeKey;
  name: string;
}>;

const keepAlways = () => true;

export default function DesignSvgComponent({
  className,
  format,
  nodeKey,
  name,
}: DesignSvgComponentProps): JSX.Element {
  const [editor] = useLexicalComposerContext();
  const isEditable = useLexicalEditable();
  const svgs = useDesignSvgs();
  const palette = useDocumentPalette();
  const [modal, showModal] = useModal();
  // The Change button's clicks stay the button's: the editor would select the block.
  const kept = useKeptEvents(KEPT_EVENTS, keepAlways);
  const svg = Array.isArray(svgs)
    ? svgs.find(each => each.name === name)
    : undefined;
  const Drawing = svg?.Component;

  const change = () =>
    showModal('Change the design SVG', onClose => (
      <Suspense fallback={<Spinner size="small" />}>
        <DesignSvgPicker
          selected={name}
          onPick={picked => {
            editor.update(() => {
              const node = $getNodeByKey(nodeKey);
              if ($isDesignSvgNode(node)) {
                node.setName(picked);
              }
            });
            onClose();
          }}
        />
      </Suspense>
    ));

  return (
    <BlockWithAlignableContents
      className={className}
      format={format}
      nodeKey={nodeKey}
    >
      <div data-lexical-design-svg-block={name} style={{ width: '100%' }}>
        {isEditable && (
          <div
            ref={kept}
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              marginBottom: 4,
            }}
          >
            <Button
              size="small"
              variant="invisible"
              leadingVisual={ArrowSwitchIcon}
              data-design-svg-change=""
              onMouseDown={event => event.preventDefault()}
              onClick={change}
            >
              Change
            </Button>
          </div>
        )}
        <Box
          sx={{
            position: 'relative',
            width: '100%',
            aspectRatio: '16 / 9',
            maxHeight: 480,
            overflow: 'hidden',
            display: 'flex',
          }}
        >
          {svgs === null && (
            <Box sx={{ m: 'auto' }}>
              <Spinner size="medium" />
            </Box>
          )}
          {svgs instanceof Error && (
            <Text sx={{ m: 'auto', color: 'danger.fg' }}>
              The design SVGs could not be loaded: {svgs.message}
            </Text>
          )}
          {Array.isArray(svgs) && !Drawing && (
            <Text sx={{ m: 'auto', color: 'fg.muted' }}>
              The design library has no SVG named {name}.
            </Text>
          )}
          {Drawing && <Drawing {...(palette ? { colors: palette } : {})} />}
        </Box>
        {modal}
      </div>
    </BlockWithAlignableContents>
  );
}
