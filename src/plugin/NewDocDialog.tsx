/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The "new document" dialog: a title, a family, and what it starts from —
 * the starter, or a copy of one of the examples. Mounted in the host's
 * `root` slot and shown when the store says so, which is how a command or a
 * keystroke opens it from outside React.
 *
 * @module plugin/NewDocDialog
 */

import type { FormEvent, JSX } from 'react';
import { useEffect, useState } from 'react';
import {
  Dialog,
  Flash,
  FormControl,
  Radio,
  RadioGroup,
  TextInput,
} from '@primer/react';
import { Box } from '@datalayer/primer-addons';
import { DOC_EXAMPLES, cancelNewDoc, createDoc, useDocsState } from './store';

/** The "Start from" value of the starter; an example's is its id. */
const STARTER = '';

export const NewDocDialog = (): JSX.Element | null => {
  const { creating, creatingFrom } = useDocsState();
  const [title, setTitle] = useState('');
  const [collection, setCollection] = useState('');
  const [startFrom, setStartFrom] = useState(STARTER);
  const [error, setError] = useState<string>();

  // Each opening starts from what it was opened for: an example, or the starter.
  useEffect(() => {
    if (creating) {
      setStartFrom(creatingFrom ?? STARTER);
    }
  }, [creating, creatingFrom]);

  if (!creating) {
    return null;
  }

  const submit = (): void => {
    if (!title.trim()) {
      return;
    }
    createDoc({
      title: title.trim(),
      collection: collection.trim() || undefined,
      example: startFrom || undefined,
    })
      .then(() => {
        setTitle('');
        setCollection('');
        setStartFrom(STARTER);
        setError(undefined);
      })
      .catch((reason: Error) => setError(reason.message));
  };

  return (
    <Dialog
      title="New document"
      subtitle="A title, and what to start from; type / in the document for cells, tables, equations and more."
      onClose={cancelNewDoc}
      footerButtons={[
        { buttonType: 'default', content: 'Cancel', onClick: cancelNewDoc },
        {
          buttonType: 'primary',
          content: 'Create',
          onClick: submit,
          disabled: !title.trim(),
        },
      ]}
    >
      <Box
        as="form"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          submit();
        }}
        sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}
      >
        {error && <Flash variant="danger">{error}</Flash>}
        <FormControl required>
          <FormControl.Label>Title</FormControl.Label>
          <TextInput
            block
            autoFocus
            value={title}
            onChange={event => setTitle(event.target.value)}
            placeholder="Research notes"
          />
        </FormControl>
        <FormControl>
          <FormControl.Label>Family</FormControl.Label>
          <TextInput
            block
            value={collection}
            onChange={event => setCollection(event.target.value)}
            placeholder="Optional: groups documents in the list and the address"
          />
        </FormControl>
        <RadioGroup
          name="docs-start-from"
          onChange={value => setStartFrom(value ?? STARTER)}
        >
          <RadioGroup.Label>Start from</RadioGroup.Label>
          <FormControl>
            <Radio value={STARTER} checked={startFrom === STARTER} />
            <FormControl.Label>The starter</FormControl.Label>
            <FormControl.Caption>
              A tour of what a document holds: text, tables, equations, live
              cells.
            </FormControl.Caption>
          </FormControl>
          {DOC_EXAMPLES.map(example => (
            <FormControl key={example.id}>
              <Radio value={example.id} checked={startFrom === example.id} />
              <FormControl.Label>{example.name}</FormControl.Label>
              <FormControl.Caption>{example.description}</FormControl.Caption>
            </FormControl>
          ))}
        </RadioGroup>
      </Box>
    </Dialog>
  );
};

export default NewDocDialog;
