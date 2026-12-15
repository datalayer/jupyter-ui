/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import {
  SERVER_TRANSLATOR_CONNECTOR_PLUGIN_ID,
  translatorConnectorLessPlugin,
} from '../../jupyter/services/TranslatorConnectorLess';
import { memo, useState, useEffect, useMemo, useRef } from 'react';
import { Box } from '@datalayer/primer-addons';
import { JupyterLab } from '@jupyterlab/application';
import { PageConfig } from '@jupyterlab/coreutils';
import { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import { ServiceManager } from '@jupyterlab/services';
import { useJupyter } from '../../jupyter/JupyterUse';
import { useJupyterReactStore } from '../../state';
import { Colormode } from '../../theme/JupyterLabColormode';
import { JupyterLabAppCorePlugins } from './JupyterLabAppPlugins';
import JupyterLabAppAdapter from './JupyterLabAppAdapter';
import JupyterLabAppCss from './JupyterLabAppCss';

// The webpack public path needs to be set before loading the CSS assets.
(globalThis as any).__webpack_public_path__ =
  PageConfig.getOption('fullStaticUrl') + '/';
(window as any).__webpack_public_path__ =
  PageConfig.getOption('fullStaticUrl') + '/';

export type JupyterLabAppProps = {
  PluginType?: any;
  devMode?: boolean;
  disabledPlugins?: Array<string>;
  headless?: boolean;
  height?: string | number;
  hostId?: string;
  mimeRendererPromises?: Array<Promise<IRenderMime.IExtensionModule>>;
  mimeRenderers?: Array<IRenderMime.IExtensionModule>;
  nosplash?: boolean;
  onJupyterLab?: (jupyterLabAppdapter: JupyterLabAppAdapter) => void;
  onPlugin?: (plugin: any) => void;
  pluginId?: string;
  pluginPromises?: Array<Promise<JupyterLab.IPluginModule>>;
  plugins?: Array<JupyterLab.IPluginModule>;
  position?: string;
  serverless?: boolean;
  serviceManager?: ServiceManager.IManager;
  startDefaultKernel?: boolean;
  theme?: Colormode;
  width?: string | number;
};

const JupyterLabAppComponent = (props: JupyterLabAppProps) => {
  const {
    PluginType,
    devMode = false,
    disabledPlugins = [],
    headless = false,
    height = '100vh',
    hostId = 'app-example-id',
    mimeRendererPromises,
    mimeRenderers = [],
    nosplash = false,
    onJupyterLab = (_: JupyterLabAppAdapter) => {},
    onPlugin,
    pluginId,
    pluginPromises,
    plugins = [],
    position = 'relative',
    serverless = false,
    serviceManager: propsServiceManager,
    startDefaultKernel = false,
    theme = 'light',
    width = '100%',
    ...restProps
  } = props;
  const { serviceManager } = useJupyter({
    serverless,
    serviceManager: propsServiceManager,
    startDefaultKernel,
  });
  const setJupyterLabAdapter = useJupyterReactStore(
    state => state.setJupyterLabAdapter
  );
  const defaultMimeExtensionPromises = useMemo(
    () =>
      mimeRendererPromises ?? JupyterLabAppCorePlugins().mimeExtensionPromises,
    [mimeRendererPromises]
  );
  const defaultExtensionPromises = useMemo(
    () => pluginPromises ?? JupyterLabAppCorePlugins().extensionPromises,
    [pluginPromises]
  );
  const ref = useRef<HTMLDivElement>(null);
  const adapterRef = useRef<JupyterLabAppAdapter | null>(null);
  const [_, setAdapter] = useState<JupyterLabAppAdapter>();
  useEffect(() => {
    // Guard against creating multiple adapters
    if (adapterRef.current) {
      return;
    }
    if (ref && serviceManager) {
      const adapter = new JupyterLabAppAdapter({
        PluginType,
        devMode,
        // With no server, the translations are answered here: the server's connector would fail, and with it
        // the translator and every plugin that needs one.
        disabledPlugins: serverless
          ? [...disabledPlugins, SERVER_TRANSLATOR_CONNECTOR_PLUGIN_ID]
          : disabledPlugins,
        headless,
        height,
        hostId,
        mimeRendererPromises: defaultMimeExtensionPromises,
        mimeRenderers,
        nosplash,
        onJupyterLab,
        onPlugin,
        pluginId,
        pluginPromises: defaultExtensionPromises,
        plugins: serverless
          ? [...plugins, { default: translatorConnectorLessPlugin }]
          : plugins,
        position,
        serverless,
        serviceManager,
        startDefaultKernel,
        theme,
        width,
        ...restProps,
      });
      adapter.ready.then(() => {
        setJupyterLabAdapter(adapter);
        onJupyterLab(adapter!);
        if (pluginId && PluginType && onPlugin) {
          const plugin = adapter!.service(pluginId) as typeof PluginType;
          onPlugin(plugin);
        }
      });
      adapterRef.current = adapter;
      setAdapter(adapter);
    }
  }, [hostId, ref, serviceManager, theme]);
  return (
    <>
      <Box
        sx={{
          '& .jp-LabShell': {
            position: position as any,
            height: height as any,
            width: width as any,
            display: headless ? 'none' : 'inherit',
          },
        }}
      >
        <JupyterLabAppCss theme={theme} />
        <div ref={ref} id={hostId} />
      </Box>
    </>
  );
};

export const JupyterLabApp = memo(JupyterLabAppComponent);

export default JupyterLabApp;
