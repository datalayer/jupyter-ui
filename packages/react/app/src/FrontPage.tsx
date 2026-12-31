/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The front page of `jupyter-react server`: what it is, over its artwork,
 * before the list of notebooks. Laid out as the Decks, Docs and Cells front
 * pages are: a hero card with the artwork washed out under the copy, then
 * bands set against one measure, each named by a monospace label.
 */

import type { ReactNode } from 'react';
import { Text } from '@primer/react';
import { Box, Card, useColorPalette } from '@datalayer/primer-addons';
import { SvgNotebookArtifact } from '@datalayer/design';

/** The measure the page is set against. */
export const FRONT_PAGE_WIDTH = 1200;

const LABEL = {
  fontFamily: 'mono',
  fontSize: '11px',
  fontWeight: 'bold',
  letterSpacing: '0.16em',
  textTransform: 'uppercase',
  color: 'accent.fg',
} as const;

/** The small label that names a band, after a short rule. */
export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <Box display="flex" alignItems="center" gap={2} mb={3}>
      <Box width={24} height="1px" bg="accent.fg" opacity={0.5} />
      <Text sx={LABEL}>{children}</Text>
    </Box>
  );
}

/** What Jupyter React serves, over its artwork. */
export function NotebooksHero() {
  const palette = useColorPalette();
  return (
    <Box maxWidth={FRONT_PAGE_WIDTH} mx="auto">
      <Card
        variant="subtle"
        border
        shadow="none"
        position="relative"
        overflow="hidden"
      >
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
          sx={{ '& svg': { maxHeight: '100% !important' } }}
        >
          <SvgNotebookArtifact />
        </Box>
        <Box
          position="absolute"
          inset={0}
          background={`linear-gradient(to top, ${palette.bg} 6%, ${palette.bg}D9 34%, ${palette.bg}00 78%)`}
        />
        <Box
          position="relative"
          p={[4, 5]}
          minHeight={[300, 380, 420]}
          display="flex"
          flexDirection="column"
          justifyContent="flex-end"
        >
          <Text sx={{ ...LABEL, mb: 3 }}>Jupyter React</Text>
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
            Your notebooks,
            <br />
            with an agent beside them
          </Text>
          <Text
            as="p"
            sx={{
              fontSize: [2, 3],
              lineHeight: 1.55,
              maxWidth: 720,
              color: 'fg.muted',
              m: 0,
            }}
          >
            The Jupyter notebooks of this directory, opened, edited and run in
            the browser on a local kernel, and an AI agent that reads, writes
            and runs their cells with you.
          </Text>
        </Box>
      </Card>
    </Box>
  );
}

/** A band of the page: the measure and the rhythm. */
export function Band({ children }: { children: ReactNode }) {
  return (
    <Box maxWidth={FRONT_PAGE_WIDTH} mx="auto" py={[4, 5]}>
      {children}
    </Box>
  );
}
