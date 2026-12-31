/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The front page of `docs server`: what the application is, then the
 * documents, then the examples a new document can start from.
 *
 * Laid out as the Decks front page is (and the datalayer.design home page):
 * a hero card with the document artwork as its backdrop, washed out under
 * the copy, then a band against the same measure, named by a monospace label
 * over a short rule.
 */

import { useState, type ReactNode } from 'react';
import { Flash, IconButton, Text, useConfirm } from '@primer/react';
import { FileIcon, LightBulbIcon, TrashIcon } from '@primer/octicons-react';
import { Box, Card, useColorPalette } from '@datalayer/primer-addons';
import { SvgDocumentArtifact } from '@datalayer/design';
import {
  DOC_EXAMPLES,
  beginNewDoc,
  docId,
  openDoc,
  removeDoc,
  useDocEntries,
} from '../../src/plugin';

/** The measure the page is set against. */
const FRONT_PAGE_WIDTH = 1200;

const LABEL = {
  fontFamily: 'mono',
  fontSize: '11px',
  fontWeight: 'bold',
  letterSpacing: '0.16em',
  textTransform: 'uppercase',
  color: 'accent.fg',
} as const;

/** The small label that names a band, after a rule so it is not a stray line. */
function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <Box display="flex" alignItems="center" gap={2} mb={3}>
      <Box width={24} height="1px" bg="accent.fg" opacity={0.5} />
      <Text sx={LABEL}>{children}</Text>
    </Box>
  );
}

/** What Docs is, over its artwork. */
function DocsHero() {
  const palette = useColorPalette();
  return (
    <Box maxWidth={FRONT_PAGE_WIDTH} mx="auto">
      <Card variant="subtle" border shadow="none" position="relative" overflow="hidden">
        {/* Decorative: the copy says what the drawing shows. */}
        <Box
          aria-hidden="true"
          position="absolute"
          top={0}
          bottom={0}
          right={0}
          left={[0, 0, '30%']}
          display="flex"
          alignItems="center"
          justifyContent="center"
          opacity={0.9}
        >
          <SvgDocumentArtifact />
        </Box>
        {/* The wash under the words, the artwork left alone above them. */}
        <Box
          position="absolute"
          inset={0}
          background={`linear-gradient(to top, ${palette.bg} 6%, ${palette.bg}D9 34%, ${palette.bg}00 78%)`}
        />
        <Box
          position="relative"
          p={[4, 5]}
          minHeight={[340, 420, 460]}
          display="flex"
          flexDirection="column"
          justifyContent="flex-end"
        >
          <Text sx={{ ...LABEL, mb: 3 }}>Datalayer Docs</Text>
          <Text
            as="h1"
            sx={{
              fontSize: [5, 6, 7],
              lineHeight: 1.05,
              letterSpacing: '-0.03em',
              mt: 0,
              mb: 3,
              maxWidth: 880,
              color: 'fg.default',
            }}
          >
            Documents,
            <br />
            with live code
          </Text>
          <Text
            as="p"
            sx={{ fontSize: [2, 3], lineHeight: 1.55, maxWidth: 720, color: 'fg.muted', m: 0 }}
          >
            Rich documents where a Jupyter cell sits beside the text, tables, equations, diagrams
            and images: written, run and kept together, and open to your agents.
          </Text>
        </Box>
      </Card>
    </Box>
  );
}

/** The documents, each a card that opens it, with a delete button. */
function DocumentCards() {
  const entries = useDocEntries();
  const confirm = useConfirm();
  const [error, setError] = useState<string>();
  const remove = async (id: string) => {
    const sure = await confirm({
      title: `Delete ${id}?`,
      content: 'The document is removed from the store. This cannot be undone.',
      confirmButtonContent: 'Delete',
      confirmButtonType: 'danger',
    });
    if (!sure) {
      return;
    }
    try {
      setError(undefined);
      await removeDoc(id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  };
  if (entries.length === 0) {
    return (
      <Text as="p" sx={{ color: 'fg.muted', m: 0 }}>
        No document yet: New document, in the sidebar, starts one, or start from an example
        below.
      </Text>
    );
  }
  return (
    <>
      {error && (
        <Flash variant="danger" sx={{ mb: 3 }}>
          {error}
        </Flash>
      )}
      <Box
        display="grid"
        gridTemplateColumns={['1fr', 'repeat(2, 1fr)', 'repeat(3, 1fr)']}
        gap={3}
      >
        {entries.map(entry => {
          const id = docId(entry);
          return (
            <Card
              key={id}
              border
              shadow="none"
              variant="subtle"
              interactive
              flexDirection="row"
              alignItems="flex-start"
              gap={2}
              p={3}
              position="relative"
            >
              <Box sx={{ color: 'accent.fg', pt: '2px' }}>
                <FileIcon size={16} />
              </Box>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                {/* The whole card opens the document: the button's ::after covers it. */}
                <Box
                  as="button"
                  type="button"
                  onClick={() => openDoc(id)}
                  sx={{
                    all: 'unset',
                    cursor: 'pointer',
                    fontWeight: 'bold',
                    '&::after': { content: '""', position: 'absolute', inset: 0 },
                    '&:focus-visible::after': {
                      outline: '2px solid',
                      outlineColor: 'accent.fg',
                      borderRadius: 'inherit',
                    },
                  }}
                >
                  {entry.title}
                </Box>
                <Text as="div" sx={{ fontFamily: 'mono', fontSize: 0, color: 'fg.muted' }}>
                  {id}
                </Text>
              </Box>
              <IconButton
                icon={TrashIcon}
                variant="invisible"
                size="small"
                aria-label={`Delete ${id}`}
                sx={{ position: 'relative', zIndex: 1 }}
                onClick={() => void remove(id)}
              />
            </Card>
          );
        })}
      </Box>
    </>
  );
}

/** The examples, each a card that opens New document to start a copy of it. */
function ExampleCards() {
  return (
    <Box display="grid" gridTemplateColumns={['1fr', 'repeat(2, 1fr)', 'repeat(3, 1fr)']} gap={3}>
      {DOC_EXAMPLES.map(example => (
        <Card
          key={example.id}
          border
          shadow="none"
          variant="subtle"
          interactive
          flexDirection="row"
          alignItems="flex-start"
          gap={2}
          p={3}
          position="relative"
        >
          <Box sx={{ color: 'accent.fg', pt: '2px' }}>
            <LightBulbIcon size={16} />
          </Box>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            {/* The whole card starts a copy: the button's ::after covers it. */}
            <Box
              as="button"
              type="button"
              aria-label={`New document from the example ${example.name}`}
              onClick={() => beginNewDoc(example.id)}
              sx={{
                all: 'unset',
                cursor: 'pointer',
                fontWeight: 'bold',
                '&::after': { content: '""', position: 'absolute', inset: 0 },
                '&:focus-visible::after': {
                  outline: '2px solid',
                  outlineColor: 'accent.fg',
                  borderRadius: 'inherit',
                },
              }}
            >
              {example.name}
            </Box>
            <Text as="div" sx={{ fontSize: 1, color: 'fg.muted' }}>
              {example.description}
            </Text>
          </Box>
        </Card>
      ))}
    </Box>
  );
}

/** The page shown while no document is open. */
export function FrontPage() {
  return (
    <>
      <DocsHero />
      <Box maxWidth={FRONT_PAGE_WIDTH} mx="auto" py={[4, 5]}>
        <Eyebrow>Your documents</Eyebrow>
        <DocumentCards />
      </Box>
      <Box maxWidth={FRONT_PAGE_WIDTH} mx="auto" pb={[4, 5]}>
        <Eyebrow>Examples</Eyebrow>
        <ExampleCards />
      </Box>
    </>
  );
}
