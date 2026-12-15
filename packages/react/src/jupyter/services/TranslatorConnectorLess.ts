/*
 * Copyright (c) 2021-2023 Datalayer, Inc.
 *
 * MIT License
 */

import {
  JupyterFrontEnd,
  JupyterFrontEndPlugin,
} from '@jupyterlab/application';
import { DataConnector } from '@jupyterlab/statedb';
import type { ILanguageList, Language } from '@jupyterlab/translation';
import { ITranslatorConnector } from '@jupyterlab/translation';

/** JupyterLab's own connector, which asks the server for the translations: replaced when there is no server. */
export const SERVER_TRANSLATOR_CONNECTOR_PLUGIN_ID =
  '@jupyterlab/translation-extension:translator-connector';

/**
 * The translations with no server to ask: none, so the strings are JupyterLab's own (English). The translator
 * starts at once, and the plugins that need it with it.
 */
export class TranslatorConnectorLess
  extends DataConnector<Language, Language, { language: string } | undefined>
  implements ITranslatorConnector
{
  fetch(): Promise<ILanguageList>;
  fetch(opts: { language: string }): Promise<Language>;
  fetch(_opts?: { language: string }): Promise<Language | ILanguageList> {
    return Promise.resolve({ data: {}, message: '' } as ILanguageList);
  }
}

/** Provides {@link TranslatorConnectorLess} in place of the server's connector. */
export const translatorConnectorLessPlugin: JupyterFrontEndPlugin<ITranslatorConnector> =
  {
    id: '@datalayer/jupyter-react:translator-connector-less',
    description: 'Translations with no server: none, the strings as written.',
    autoStart: true,
    provides: ITranslatorConnector,
    activate: (_: JupyterFrontEnd): ITranslatorConnector =>
      new TranslatorConnectorLess(),
  };
