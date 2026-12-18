/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The contribution point the notebooks plugin joins.
 *
 * @module plugin/points
 */

import { defineContributionPoint } from '@datalayer/reactor';

/**
 * The reactor shell's view point, by id: `@datalayer/reactor-shell` declares
 * it as `reactor.shell.view`, and points are keyed by id, so this plugin
 * contributes a "Notebooks" view to whichever shell is mounted without
 * depending on the shell package.
 */
export const ShellView = defineContributionPoint<{
  id: string;
  title: string;
  order?: number;
}>('reactor.shell.view');
