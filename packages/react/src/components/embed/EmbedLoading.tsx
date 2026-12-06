/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import type { JSX } from 'react';
import { Box } from '@datalayer/primer-addons';

/** A placeholder of the embed's size while it loads or its kernel starts. */
export const EmbedLoading = ({
  height,
  label,
}: {
  height: string;
  label: string;
}): JSX.Element => (
  <Box
    aria-busy="true"
    aria-label={label}
    sx={{
      height,
      bg: 'neutral.subtle',
      '@keyframes jupyter-embed-pulse': {
        '0%, 100%': { opacity: 1 },
        '50%': { opacity: 0.5 },
      },
      animation: 'jupyter-embed-pulse 1.6s ease-in-out infinite',
    }}
  />
);

export default EmbedLoading;
