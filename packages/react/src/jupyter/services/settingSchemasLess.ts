/*
 * Copyright (c) 2021-2023 Datalayer, Inc.
 *
 * MIT License
 */

import type { ISettingRegistry } from '@jupyterlab/settingregistry';

const object = (
  properties: Record<string, unknown>
): ISettingRegistry.ISchema =>
  ({
    type: 'object',
    properties: Object.fromEntries(
      Object.entries(properties).map(([key, value]) => [
        key,
        {
          type: Array.isArray(value) ? 'array' : (typeof value as string),
          default: value,
        },
      ])
    ),
  }) as unknown as ISettingRegistry.ISchema;

/** A schema its plugin completes as it starts: the registry holds the settings until it has (JupyterLab's flag). */
const completed = (
  properties: Record<string, unknown>
): ISettingRegistry.ISchema => ({
  ...object(properties),
  'jupyter.lab.transform': true,
});

/**
 * The settings a Jupyter Server reads from the plugins' schemas, for the JupyterLab plugins that cannot start
 * without their defaults: the values are those of JupyterLab's own `schema/*.json`.
 *
 * The translator reads its locale and the main menu its menus as they start, and the plugins that need one of
 * them start after it; the others here read a default without looking whether there is one.
 */
export const SETTING_SCHEMAS_LESS: Record<string, ISettingRegistry.ISchema> = {
  '@jupyterlab/translation-extension:plugin': object({
    locale: 'default',
    stringsPrefix: '!!',
    displayStringsPrefix: false,
  }),
  '@jupyterlab/shortcuts-extension:shortcuts': completed({ shortcuts: [] }),
  '@jupyterlab/mainmenu-extension:plugin': completed({ menus: [] }),
  '@jupyterlab/application-extension:context-menu': completed({
    contextMenu: [],
    disabled: false,
  }),
  '@jupyterlab/application-extension:shell': object({
    hiddenMode: 'display',
    startMode: '',
    layout: {
      single: {
        'Linked Console': { area: 'down' },
        Inspector: { area: 'down' },
        'Cloned Output': { area: 'down' },
      },
      multiple: {},
    },
    dockPanelPadding: true,
    activityBarPosition: 'side',
    optimizeResize: true,
    zoomOnWheel: false,
  }),
  '@jupyterlab/completer-extension:manager': completed({
    availableProviders: {
      'CompletionProvider:context': 500,
      'CompletionProvider:kernel': 550,
    },
    providerTimeout: 1000,
    showDocumentationPanel: false,
    autoCompletion: false,
    suppressIfInlineCompleterActive: true,
  }),
  '@jupyterlab/completer-extension:inline-completer': completed({
    providers: {},
    showWidget: 'onHover',
    showShortcuts: true,
    suppressIfTabCompleterActive: true,
    streamingAnimation: 'uncover',
    minLines: 0,
    maxLines: 0,
    reserveSpaceForLongest: false,
    editorResizeDelay: 1000,
    ghostSyntaxHighlighting: false,
  }),
  '@jupyterlab/docmanager-extension:plugin': completed({
    autosave: true,
    autosaveInterval: 120,
    confirmClosingDocument: false,
    lastModifiedCheckMargin: 500,
    defaultViewers: {},
    renameUntitledFileOnSave: true,
    maxNumberRecents: 10,
  }),
  '@jupyterlab/filebrowser-extension:browser': object({
    navigateToCurrentDirectory: false,
    useFuzzyFilter: true,
    filterDirectories: true,
    showLastModifiedColumn: true,
    showDateCreatedColumn: false,
    showFileSizeColumn: false,
    showHiddenFiles: false,
    showFileCheckboxes: false,
    showFullPath: false,
    sortNotebooksFirst: false,
    sortFileNamesNaturally: true,
    singleClickNavigation: false,
    autoOpenUploads: true,
    maxAutoOpenSizeMB: 50,
    allowFileUploads: true,
    breadcrumbs: { minimumLeftItems: 0, minimumRightItems: 2 },
    showFileFilter: false,
    clearFilterOnNavigation: true,
  }),
};
