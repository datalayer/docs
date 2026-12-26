/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A picker of the Datalayer design library's SVGs: a search field over a
 * grid of thumbnails, each the SVG itself drawn small in the document's
 * theme. What the `/` menu's and the Insert menu's *Design SVG* open, and
 * what a design SVG block's *Change* opens.
 *
 * The list is the decks' design-svg plugin's (`loadDesignSvgs`), fetched
 * when the picker is first drawn.
 *
 * @module components/DesignSvgPicker
 */

import type { JSX } from 'react';
import { useMemo, useState } from 'react';
import type { LexicalEditor } from 'lexical';
import { Spinner, Text, TextInput } from '@primer/react';
import { Box } from '@datalayer/primer-addons';
import { SearchIcon } from '@primer/octicons-react';
import { DECKS_DESIGN_SVG_PROVIDER } from '@datalayer/decks/plugin/design-svg';
import { INSERT_DESIGN_SVG_COMMAND } from '../extensions/DesignSvgExtension';
import { useDesignSvgs, useDocumentPalette, type DesignSvg } from './designSvgs';

/** Whether an SVG answers what was typed: its name or what it draws. */
const matches = (svg: DesignSvg, query: string): boolean => {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const text = `${svg.name} ${svg.description ?? ''}`.toLowerCase();
  return words.every(word => text.includes(word));
};

type DesignSvgPickerProps = {
  /** Told the name of the SVG picked. */
  onPick: (name: string) => void;
  /** The SVG shown as picked already, if any. */
  selected?: string;
};

export function DesignSvgPicker({
  onPick,
  selected,
}: DesignSvgPickerProps): JSX.Element {
  const svgs = useDesignSvgs();
  const palette = useDocumentPalette();
  const [query, setQuery] = useState('');
  const shown = useMemo(
    () => (Array.isArray(svgs) ? svgs.filter(svg => matches(svg, query)) : []),
    [svgs, query],
  );
  return (
    <Box
      data-design-svg-picker=""
      sx={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}
    >
      <TextInput
        autoFocus
        block
        leadingVisual={SearchIcon}
        aria-label={`Search the ${DECKS_DESIGN_SVG_PROVIDER}`}
        placeholder={`Search the ${DECKS_DESIGN_SVG_PROVIDER}`}
        value={query}
        onChange={event => setQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && shown.length > 0) {
            event.preventDefault();
            onPick(shown[0].name);
          }
        }}
      />
      {svgs === null && (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
          <Spinner size="medium" />
        </Box>
      )}
      {svgs instanceof Error && (
        <Text sx={{ color: 'danger.fg' }}>
          The design SVGs could not be loaded: {svgs.message}
        </Text>
      )}
      {Array.isArray(svgs) && (
        <>
          <Text sx={{ fontSize: 0, color: 'fg.muted' }}>
            {shown.length} of {svgs.length}
          </Text>
          <Box
            role="listbox"
            aria-label={DECKS_DESIGN_SVG_PROVIDER}
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
              gap: 2,
              maxHeight: '60vh',
              overflowY: 'auto',
              pr: 1,
            }}
          >
            {shown.map(svg => {
              const Drawing = svg.Component;
              const picked = svg.name === selected;
              return (
                <Box
                  as="button"
                  type="button"
                  key={svg.name}
                  role="option"
                  aria-selected={picked}
                  title={svg.description}
                  data-design-svg-option={svg.name}
                  onClick={() => onPick(svg.name)}
                  sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1,
                    p: 1,
                    border: '1px solid',
                    borderColor: picked ? 'accent.emphasis' : 'border.default',
                    borderRadius: 2,
                    bg: 'canvas.default',
                    color: 'fg.default',
                    cursor: 'pointer',
                    textAlign: 'left',
                    '&:hover, &:focus-visible': {
                      borderColor: 'accent.fg',
                      bg: 'canvas.subtle',
                    },
                  }}
                >
                  <Box
                    aria-hidden
                    sx={{
                      position: 'relative',
                      width: '100%',
                      aspectRatio: '16 / 9',
                      overflow: 'hidden',
                      pointerEvents: 'none',
                    }}
                  >
                    <Drawing {...(palette ? { colors: palette } : {})} />
                  </Box>
                  <Text
                    sx={{
                      fontSize: 0,
                      fontFamily: 'mono',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {svg.name}
                  </Text>
                </Box>
              );
            })}
          </Box>
        </>
      )}
    </Box>
  );
}

/** The picker as the insert menus show it: the SVG picked goes into the document. */
export function InsertDesignSvgDialog({
  activeEditor,
  onClose,
}: {
  activeEditor: LexicalEditor;
  onClose: () => void;
}): JSX.Element {
  return (
    <DesignSvgPicker
      onPick={name => {
        activeEditor.dispatchCommand(INSERT_DESIGN_SVG_COMMAND, name);
        onClose();
      }}
    />
  );
}

export default InsertDesignSvgDialog;
