/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The "new document" dialog: a title and a family. Mounted in the host's
 * `root` slot and shown when the store says so, which is how a command or a
 * keystroke opens it from outside React.
 *
 * @module plugin/NewDocDialog
 */

import type { FormEvent, JSX } from 'react';
import { useState } from 'react';
import { Dialog, Flash, FormControl, TextInput } from '@primer/react';
import { Box } from '@datalayer/primer-addons';
import { cancelNewDoc, createDoc, useDocsState } from './store';

export const NewDocDialog = (): JSX.Element | null => {
  const { creating } = useDocsState();
  const [title, setTitle] = useState('');
  const [collection, setCollection] = useState('');
  const [error, setError] = useState<string>();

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
    })
      .then(() => {
        setTitle('');
        setCollection('');
        setError(undefined);
      })
      .catch((reason: Error) => setError(reason.message));
  };

  return (
    <Dialog
      title="New document"
      subtitle="A title to start from; type / in the document for cells, tables, equations and more."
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
      </Box>
    </Dialog>
  );
};

export default NewDocDialog;
