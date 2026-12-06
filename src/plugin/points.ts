/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The contribution points the docs plugin opens and the one it joins.
 *
 * @module plugin/points
 */

import { defineContributionPoint } from '@datalayer/reactor';
import type { DocEntry } from './store';

/**
 * Where other plugins hand in documents: folded into the catalog while the
 * contribution stands. A host can also call `registerDocs` directly.
 */
export const DocCatalog = defineContributionPoint<DocEntry>(
  'datalayer.docs.catalog',
);

/**
 * The reactor shell's view point, by id (`@datalayer/reactor-shell` declares
 * it as `reactor.shell.view`), so this plugin contributes a "Docs" view to
 * whichever shell is mounted without depending on the shell package.
 */
export const ShellView = defineContributionPoint<{
  id: string;
  title: string;
  order?: number;
}>('reactor.shell.view');
