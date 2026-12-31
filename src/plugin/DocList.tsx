/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Every document the catalog knows, grouped by family, with a "New document"
 * button, then the examples: each opens as itself, read-only, and its view
 * offers to make a copy of it.
 * Contributed to the host's sidebar slot; it reads the catalog live, so a
 * document that arrives from the server, a contribution or the dialog is
 * in the list the moment it is registered.
 *
 * @module plugin/DocList
 */

import type { JSX } from 'react';
import { useMemo } from 'react';
import { ActionList, Button, Flash, Text } from '@primer/react';
import { FileIcon, LightBulbIcon, PlusIcon } from '@primer/octicons-react';
import { Box } from '@datalayer/primer-addons';
import {
  DOC_EXAMPLES,
  EXAMPLE_COLLECTION,
  beginNewDoc,
  docId,
  isExampleDoc,
  openDoc,
  openExample,
  useDocEntries,
  useDocsState,
  type DocEntry,
} from './store';

export const DocList = (): JSX.Element => {
  const entries = useDocEntries();
  // An example open read-only is listed with the examples, not as a document.
  const docs = useMemo(
    () => entries.filter(entry => !isExampleDoc(entry)),
    [entries],
  );
  const { selected, error } = useDocsState();
  const families = useMemo(() => {
    const grouped = new Map<string, DocEntry[]>();
    for (const doc of docs) {
      // The documents of a space under its name, the others by family.
      const family = doc.space ? `From ${doc.space.name}` : doc.collection;
      grouped.set(family, [...(grouped.get(family) ?? []), doc]);
    }
    return [...grouped.entries()];
  }, [docs]);
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <Text sx={{ fontWeight: 'bold', flex: 1 }}>Documents</Text>
        <Button
          size="small"
          leadingVisual={PlusIcon}
          onClick={() => beginNewDoc()}
        >
          New document
        </Button>
      </Box>
      {error && <Flash variant="danger">{error}</Flash>}
      {docs.length === 0 ? (
        <Text sx={{ color: 'fg.muted', fontSize: 1 }}>
          No documents yet. Start one with New document.
        </Text>
      ) : (
        <ActionList>
          {families.map(([family, members]) => (
            <ActionList.Group key={family || '-'}>
              {family && (
                <ActionList.GroupHeading>{family}</ActionList.GroupHeading>
              )}
              {members.map(doc => {
                const id = docId(doc);
                return (
                  <ActionList.Item
                    key={id}
                    active={id === selected}
                    onSelect={() => openDoc(id)}
                  >
                    <ActionList.LeadingVisual>
                      <FileIcon />
                    </ActionList.LeadingVisual>
                    {doc.title}
                    <ActionList.Description variant="block">
                      {doc.space
                        ? doc.space.room
                          ? `Edited in its room, kept by ${doc.space.name}`
                          : doc.space.saves
                            ? `Saved to ${doc.space.name}`
                            : 'A copy from your space'
                        : id}
                    </ActionList.Description>
                  </ActionList.Item>
                );
              })}
            </ActionList.Group>
          ))}
        </ActionList>
      )}
      <ActionList aria-label="Examples">
        <ActionList.Group>
          <ActionList.GroupHeading>Examples</ActionList.GroupHeading>
          {DOC_EXAMPLES.map(example => (
            <ActionList.Item
              key={example.id}
              active={
                selected ===
                docId({ collection: EXAMPLE_COLLECTION, slug: example.id })
              }
              onSelect={() => openExample(example.id)}
            >
              <ActionList.LeadingVisual>
                <LightBulbIcon />
              </ActionList.LeadingVisual>
              {example.name}
              <ActionList.Description variant="block">
                {example.description}
              </ActionList.Description>
            </ActionList.Item>
          ))}
        </ActionList.Group>
      </ActionList>
    </Box>
  );
};

export default DocList;
