# Changelog

<!-- <START NEW CHANGELOG ENTRY> -->

<!-- <END NEW CHANGELOG ENTRY> -->

## Unreleased

### Changed

- Marimo is opt-in, in one entry point: `@datalayer/jupyter-react/marimo`. No other entry point imports it, so an application that does not ask for it bundles no Marimo code and shows no Marimo text. Before, every entry point with a kernel carried the reactive graph (13.6 kB of source, its kernel helper included).
- `variant="marimo"` must be registered: call `registerMarimoVariant()` from `@datalayer/jupyter-react/marimo` once before rendering. A variant that is not registered is refused with an error when the `Kernel`, `Cell`, `Output` or `Notebook` is made.
- The components know variants through a registry: `registerVariant(name, { reactive })`, `registeredVariants`, `assertVariant`, `reactiveGraph`, `IReactiveGraph`. `JupyterVariant` is `'jupyter'` or a registered name.
- `kernel.marimo` is gone: `kernel.reactive` is the variant's graph (`IReactiveGraph`), and `MarimoReactive.for(connection)` the Marimo one with `plan` and `graph`.
- `MarimoReactive`, `MarimoGraph`, `MarimoRegistration`, `KERNEL_HELPER_SOURCE`, `HELPER_NAME` and `ANSWER_MARKER` are exported by `@datalayer/jupyter-react/marimo` only, no longer by the package root.
- `KernelIndicator` shows the `Variant` row of its details only for a variant other than `jupyter`.
- `MarimoNotebook` loads Marimo's stylesheet with its runtime bundle, when the first one mounts: importing the entry point loads neither.
- What building the Marimo runtime bundle needs (`@marimo-team/frontend` and six more development dependencies) is in `packages/react/marimo/package.json`, installed by `npm run build:marimo` only. A plain `npm install` of the repository no longer installs it.

### Fixed

- `sideEffects` names the stylesheets under `lib/` and the Marimo runtime bundle, so a bundler keeps them when they are imported.

### Removed

- The Marimo stub of `@datalayer/jupyter-embed`'s build: the embed no longer reaches Marimo.

## 2.0.35

### Fixed

- A Lumino widget replaced by another leaves its container, in React StrictMode too. There the mount effect runs twice and the wrapper then skipped every later detach: an `Output` whose adapter was rebuilt (a kernel that connects, outputs that change) kept each earlier output area beside the new one, so a stored plot was drawn two times or more.

## 2.0.34

### Added

- The browser kernel takes the packages it loads at boot: `createLiteServiceManager(true, { packages: ['numpy'] })`. They are packages of the Pyodide distribution, loaded with Pyodide before any code runs, so a cell imports them at once, also from code run through `exec`. `withPyodidePackages` and `PYODIDE_KERNEL_PLUGIN_ID` name the page setting behind it (`litePluginSettings`).

## 2.0.33

### Changed

- Notebook collaboration runs on Loro by default, Yjs by choice: `LoroCollaborationProvider`, `createCollaborationProvider` and `datalayerRoom`. The provider makes the shared model, and says when the room turns read-only (`readOnlyChanged`).
- The Loro notebook model comes from `@datalayer/nbmodel` 2.0.0 and the provider from `@datalayer/loro-sync` 2.0.0.

## 2.0.31

### Changed

- No Jupyter server is used by default. Code runs on Pyodide (`lite`), on a Jupyter server named by `jupyterServerUrl` (prop or the page's `jupyter-config-data`), or on a `serviceManager` you pass in (a Datalayer cloud runtime). With none of those, no connection is made: the service manager is the one that asks no server, and components that need a kernel show that they have none. Asking for a kernel (`startDefaultKernel`, `useRunningKernelId`, `useRunningKernelIndex`) with nothing to run it logs an error.
- The Jupyter server on core1 is disabled. `DEFAULT_JUPYTER_SERVER_URL` and `DEFAULT_JUPYTER_SERVER_TOKEN` are removed; `DISABLED_CORE1_JUPYTER_SERVER_URL` names that server only to list it as disabled. The example picker lists where code runs (Pyodide, local Jupyter server) and shows the core1 server as a disabled entry.
- A named server is given no token unless you give one (`jupyterServerToken` or the page's `token`).
- The examples, stories and documentation use Pyodide or the local Jupyter server (`http://localhost:8686/api/jupyter-server`, `npm run jupyter:server`). `npm start` no longer checks a hosted server.

## 0.9.7

### Changed

- The command that serves the notebooks of a directory is now `jupyter-react server` (and `datalayer notebooks server` in the Datalayer CLI); `serve` is gone.
- While its Jupyter server starts, `jupyter-react server` shows `Starting Jupyter in <directory>…` beside an animated runner, cleared once Jupyter answers; off a terminal (a pipe, CI) it prints the line once.
