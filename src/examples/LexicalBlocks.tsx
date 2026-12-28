/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The video, deck and spreadsheet blocks, in a document.
 *
 * Opens on a video block recording in the page, a deck of three slides and a
 * small budget spreadsheet. Type `/` for more: "Video", "Deck Slide" and
 * "Spreadsheet".
 *
 * The video block needs nothing: the browser records, and the page keeps the
 * file in memory until it reloads.
 *
 * @module examples/LexicalBlocks
 */

import { Heading, Text } from '@primer/react';
import { Box } from '@datalayer/primer-addons';
import { Editor, LexicalPrimerThemeProvider, LexicalProvider } from '..';
import { useExampleThemeStore } from './themeStore';

const text = (value: string) => ({
  detail: 0,
  format: 0,
  mode: 'normal',
  style: '',
  text: value,
  type: 'text',
  version: 1,
});

const paragraph = (value: string) => ({
  children: [text(value)],
  direction: 'ltr',
  format: '',
  indent: 0,
  type: 'paragraph',
  version: 1,
  textFormat: 0,
  textStyle: '',
});

const INITIAL_STATE = JSON.stringify({
  root: {
    children: [
      {
        children: [text('Video, deck and spreadsheet blocks')],
        direction: 'ltr',
        format: '',
        indent: 0,
        type: 'heading',
        version: 1,
        tag: 'h1',
      },
      paragraph(
        'Type / and pick "Video", "Deck Slide" or "Spreadsheet" to add more.',
      ),
      paragraph(
        "A Video block: the browser records the screen or the camera, with no account. The video stays in this page's memory and is lost on reload.",
      ),
      {
        type: 'video',
        version: 1,
        format: '',
        recordingId: '',
        recorded: false,
      },
      paragraph(
        "A deck: click it, then the arrow keys move it; the tools button above it shows the deck's controls (thumbnails, present, draw, template, layout, edit slide…), and every change is kept in the document.",
      ),
      {
        type: 'deck',
        version: 1,
        format: '',
        spec: {
          deck: { title: 'Decks in a document', template: 'datalayer' },
          slides: [
            {
              type: 'title',
              title: 'Decks in a document',
              meta: "The tools button above shows the deck's controls",
            },
            {
              type: 'bullets',
              title: 'What a deck block does',
              items: [
                'Draws a `DeckSpec` with **@datalayer/decks**',
                'Click it, then the arrow keys to move',
                "Its tools button shows the deck's own controls",
                'Every change made with them is kept in the document',
              ],
            },
            {
              type: 'statement',
              statement: 'Slides are data; the template decides how they look.',
            },
          ],
        },
      },
      paragraph(
        'A spreadsheet: edit it in place — its formulas recalculate, and every change is kept in the document.',
      ),
      {
        type: 'spreadsheet',
        version: 1,
        format: '',
        height: 220,
        workbook: {
          version: 1,
          sheets: [
            {
              id: 's1',
              name: 'Budget',
              rows: {
                '0': {
                  cells: { '0': { v: 'Item', s: 1 }, '1': { v: 'Cost', s: 1 } },
                },
                '1': { cells: { '0': { v: 'Rent' }, '1': { v: 1200 } } },
                '2': { cells: { '0': { v: 'Cloud' }, '1': { v: 340 } } },
                '3': { cells: { '0': { v: 'Licences' }, '1': { v: 95 } } },
                '4': {
                  cells: {
                    '0': { v: 'Total', s: 1 },
                    '1': { f: 'SUM(B2:B4)', s: 1 },
                  },
                },
              },
            },
          ],
          styles: [{}, { bold: true }],
        },
      },
      paragraph(''),
    ],
    direction: 'ltr',
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
});

export const LexicalBlocks = () => (
  <LexicalPrimerThemeProvider useStore={useExampleThemeStore}>
    <Box sx={{ p: 3, display: 'grid', gap: 2 }}>
      <Box>
        <Heading as="h2" sx={{ mb: 1 }}>
          Video, Deck and Spreadsheet Blocks
        </Heading>
        <Text as="p" sx={{ m: 0, color: 'var(--fgColor-muted)' }}>
          Record a video in the page; draw a deck and work on it with its
          controls; edit a spreadsheet in place.
        </Text>
      </Box>
      <LexicalProvider>
        <Editor
          treeView
          initialEditorState={INITIAL_STATE}
          runtimeEnabled={false}
        />
      </LexicalProvider>
    </Box>
  </LexicalPrimerThemeProvider>
);

export default LexicalBlocks;
