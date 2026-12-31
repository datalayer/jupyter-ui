/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Export and Import, two split buttons beside the open notebook's Save.
 *
 * Export's main part downloads the whole notebook as YAML
 * (`<name>.notebook.yaml`); its menu downloads the active cell alone
 * (`<name>-cell-<n>.cell.yaml`). It works on an example too.
 *
 * Import's main part reads a YAML, JSON or `.ipynb` file and replaces the
 * whole notebook with it; its menu adds the cells of a notebook file, or the
 * one cell of a cell file, after the last cell. A file whose shape does not
 * fit the way asked is refused, with why, before anything changes. Import is
 * off on an example, which is read-only.
 *
 * @module plugin/NotebookSpecButtons
 */

import type { ChangeEvent, JSX } from 'react';
import { useRef } from 'react';
import {
  Box,
  SplitButton,
  type SplitButtonOption,
} from '@datalayer/primer-addons';
import {
  DownloadIcon,
  FileIcon,
  PlusIcon,
  UploadIcon,
} from '@primer/octicons-react';
import {
  cellSpecFileName,
  cellToYaml,
  notebookSpecFileName,
  notebookToYaml,
  planImport,
  readSpecFile,
  type ImportMode,
} from './notebookSpec';
import {
  applyImportToOpenNotebook,
  openActiveCell,
  openNotebookContent,
} from './store';

/** What the buttons say once they are done, or why they could not. */
export type SpecMessage = { variant: 'success' | 'danger'; text: string };

type ExportChoice = 'notebook' | 'cell';

const EXPORT_OPTIONS: SplitButtonOption<ExportChoice>[] = [
  {
    value: 'notebook',
    label: 'The whole notebook',
    icon: DownloadIcon,
    description: 'Its YAML spec, every cell',
  },
  {
    value: 'cell',
    label: 'The active cell',
    icon: FileIcon,
    description: 'That cell alone, to add to another notebook',
    action: true,
    group: 'Or',
  },
];

const IMPORT_OPTIONS: SplitButtonOption<ImportMode>[] = [
  {
    value: 'replace',
    label: 'Replace the notebook',
    icon: UploadIcon,
    description: 'A notebook file becomes the whole notebook',
  },
  {
    value: 'append-cells',
    label: 'Add its cells',
    icon: PlusIcon,
    description: 'Every cell of a notebook file, after the last one',
    action: true,
    group: 'Or',
  },
  {
    value: 'append-cell',
    label: 'Add a cell',
    icon: PlusIcon,
    description: 'The cell of a one-cell export, after the last one',
    action: true,
    group: 'Or',
  },
];

/** What the file input takes. */
export const IMPORT_ACCEPT = '.yaml,.yml,.json,.ipynb';

/** Hand a text to the reader as a file to save. */
const download = (text: string, fileName: string): void => {
  const url = URL.createObjectURL(
    new Blob([text], { type: 'application/yaml' })
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};

const IMPORTED: Record<ImportMode, (fileName: string) => string> = {
  replace: fileName => `${fileName} now is the notebook: Save keeps it.`,
  'append-cells': fileName =>
    `The cells of ${fileName} were added at the end: Save keeps them.`,
  'append-cell': fileName =>
    `The cell of ${fileName} was added at the end: Save keeps it.`,
};

export const NotebookSpecButtons = ({
  name,
  readOnly,
  onMessage,
}: {
  /** The notebook's name, for the files it exports to. */
  name: string;
  /** An example: Export only. */
  readOnly: boolean;
  onMessage: (message: SpecMessage | undefined) => void;
}): JSX.Element => {
  const input = useRef<HTMLInputElement>(null);
  const mode = useRef<ImportMode>('replace');
  const attempt = (action: () => void) => {
    try {
      action();
    } catch (error) {
      onMessage({
        variant: 'danger',
        text: String((error as Error).message ?? error),
      });
    }
  };
  const exportAs = (choice: ExportChoice) =>
    attempt(() => {
      if (choice === 'notebook') {
        download(
          notebookToYaml(openNotebookContent()),
          notebookSpecFileName(name)
        );
      } else {
        const { cell, index } = openActiveCell();
        download(cellToYaml(cell), cellSpecFileName(name, index));
      }
      onMessage(undefined);
    });
  const importAs = (asked: ImportMode) => {
    mode.current = asked;
    input.current?.click();
  };
  const imported = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Emptied: the same file picked again is a change too.
    event.target.value = '';
    if (!file) {
      return;
    }
    const text = await file.text();
    attempt(() => {
      const plan = planImport(
        readSpecFile(text, file.name),
        mode.current,
        file.name
      );
      applyImportToOpenNotebook(plan);
      onMessage({ variant: 'success', text: IMPORTED[plan.mode](file.name) });
    });
  };
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
      <SplitButton<ExportChoice>
        aria-label="Export"
        menuLabel="Export options"
        options={EXPORT_OPTIONS}
        value="notebook"
        onRun={exportAs}
        onSelect={exportAs}
      >
        Export
      </SplitButton>
      <SplitButton<ImportMode>
        aria-label="Import"
        menuLabel="Import options"
        options={IMPORT_OPTIONS}
        value="replace"
        disabled={readOnly}
        onRun={importAs}
        onSelect={importAs}
      >
        Import
      </SplitButton>
      <input
        ref={input}
        type="file"
        accept={IMPORT_ACCEPT}
        hidden
        aria-label="The notebook file to import"
        data-testid="notebook-import-file"
        onChange={event => void imported(event)}
      />
    </Box>
  );
};
