[![Datalayer](https://images.datalayer.io/legacy/datalayer-25.svg)](https://datalayer.ai)

[![Become a Sponsor](https://img.shields.io/static/v1?label=Become%20a%20Sponsor&message=%E2%9D%A4&logo=GitHub&style=flat&color=1ABC9C)](https://github.com/sponsors/datalayer)

# 🪐 ⚛️ Jupyter React

> [!IMPORTANT]
> **Jupyter React 2.0 Released!** 🎉
>
> This major release includes **breaking changes** for the `Jupyter` and `Notebook` components:
>
> - The `Notebook2` component is now the default `Notebook`
> - Instead of using `startDefaultKernel` prop on components, use the `useJupyter({ startDefaultKernel: true })` hook to get `serviceManager` and `defaultKernel`, then pass them explicitly to `Notebook2`
> - Notebook component now require `kernel` and `serviceManager` props with conditional rendering
> - See the [examples](./src/examples) for migration patterns (e.g., [PyGWalker.tsx](./src/examples/PyGWalker.tsx))

> Jupyter React is a set of [React.js](https://reactjs.org) components that allow a frontend developer to build data products compatible with the [Jupyter](https://jupyter.org) ecosystem. The user interface delivers executable notebooks and cells.

The below image shows a gallery of the available React.js components ready to be used in you custom application. These open source components are used to build the online [Datalayer service](https://datalayer.ai), a collaborative platform for data analysis.

<div align="center" style="text-align: center">
  <img alt="Jupyter React Gallery" src="https://datalayer-jupyter-examples.s3.amazonaws.com/jupyter-react-gallery.gif" />
</div>

We host a Storybook on ✨ https://jupyter-ui-storybook.datalayer.tech that showcases various low-level as high-level React.js components useful to build a Data Product.

The Jupyter(Lab) notebook is a tool that allows data scientist to analyse dataset. However, it is not easy to create a custom user interface integrated in an existing application. [Jupyter React](https://jupyter-react.datalayer.tech), an open-source library, fills that gap and provides components that a developer can easily integrate in any React.js application.

In terms of technical stack, the Jupyter(Lab) user interface is built on top of Lumino, which is an imperative way to build user interface and **can not** be consumed by industry standard declarative frameworks like React.js. As a user interface developer, if you want to create a custom data product on top of Jupyter, you have to stick to Lumino and carry-on the full notebook interface not tailored to your specific needs. This is not what you want. You just want to expose what you need, you want to develop with your favorite toolkit (like React.js) and you also want to integrate on a per-component basis the Jupyter functionality in your application.

Although a developer can embed a React.js component into JupyterLab, the reverse is not possible: you can not embed JupyterLab into a React.js application. To solve that issue, Jupyter-React ships components to easily create a React.js data product compatible with the Jupyter ecosystem. Those components can be used in any React.js application, and also in static websites like Docusaurus, Next.js or Remix. They wrap underneath the JupyterLab code and allow developing React.js applications with code execution capability. State management is based on Zustand.

```mermaid
flowchart LR
    subgraph Host["Host React Application"]
        HA[Components]
    end

    subgraph Zustand["Zustand Store"]
        ZA[Actions]
        ZS[State]
    end

    subgraph JupyterUI["Jupyter UI"]
        JR[React Components]
    end

    subgraph JupyterLab["JupyterLab/Lumino"]
        LC[Commands]
        LS[Signals]
        LW[Widgets]
    end

    subgraph Kernel["Jupyter Server"]
        K[Kernel]
    end

    HA -->|"dispatch"| ZA
    ZA -->|"proxy"| LC
    LC -->|"execute"| LW
    LW -->|"request"| K

    K -->|"response"| LS
    LS -->|"emit"| ZS
    ZS -->|"subscribe"| HA

    JR -.->|"wraps"| LW
```

IPyWidgets are supported (the Comm feature needs to be fixed). JupyterLite and PyScript support is on the roadmap. Autocompletion is also available.

You can find more context reading this [abstract](https://fosdem.org/2022/schedule/event/lt_jupyter) of the talk given at [FOSDEM 2022](https://fosdem.org/2022) ([video recording](http://bofh.nikhef.nl/events/FOSDEM/2022/L.lightningtalks/lt_jupyter.webm)).

As a React.js developer, you just write a few lines of code get a live notebook or live cell in your application.

<div align="center" style="text-align: center">
  <img alt="Jupyter React Slate" src="https://datalayer-jupyter-examples.s3.amazonaws.com/jupyter-react-snippet.png" />
</div>

The typedoc documentation is [available online](https://typedoc.datalayer.tech/datalayer/jupyter-react/0.9.0/index.html).

Jupyter React can be used in any React.js application. Install the latest `@datalayer/jupyter-react` npm package and get inspired by the [examples](https://github.com/datalayer/jupyter-ui/tree/main/examples) in this repository.

<div align="center" style="text-align: center">
  <img alt="Jupyter React Slate" src="https://datalayer-jupyter-examples.s3.amazonaws.com/jupyter-react-notebook.png" />
</div>

## Serve the notebooks of a directory

The Python package carries a command that opens the Jupyter notebooks of a directory in the browser, built with these components:

```bash
pip install jupyter-react
cd ~/analysis
jupyter-react server            # or: jupyter-react server ~/analysis
```

The browser opens on `http://127.0.0.1:8796`, where you get:

- **a front page** with the list of the `.ipynb` files of the directory and its folders (hidden folders and checkpoints left out), a button to start a new notebook (empty, or starting as a copy of an example you pick, under the name you give), and the **examples** that come with the package: one opens as it ships, **read-only** (no cell edited, added, deleted or moved, nothing run or saved, and the agent only reads it); **Make a copy** writes a copy in the directory under a free name and opens it, so you edit it and its code runs beside your files, while the example stays as it is. The sidebar lists the same two groups;
- **your Datalayer spaces** in the sidebar (the [Datalayer Spaces plugin](https://datalayer.ai/agentspecs/ui/spaces) of `@datalayer/agent-runtimes`): once signed in, browse them as a tree or a list, or in a wide view, and open a notebook of a space. It runs on the kernel of your machine (below), and is edited in the room Datalayer keeps for it, with whoever else has it open: every change is saved by the room as it is made, so there is no Save button (the header says **Saved by its room**);
- **the notebook editor**: open a notebook, edit and run its cells, and press **Save** (or the toolbar's save) to write it back to its file. Beside Save, **Export** downloads the notebook as YAML (`<name>.notebook.yaml`, nbformat as it is), or from its menu the selected cell alone (`<name>-cell-<n>.cell.yaml`), on an example too; **Import** takes a `.yaml`, `.yml`, `.json` or `.ipynb` file and replaces the whole notebook with it, or from its menu adds its cells (**Add its cells**) or the one cell of a cell export (**Add a cell**) after the last cell. A file that does not fit the way chosen is refused with the reason, and nothing changes; what an import changes is saved by Save. The address of an open notebook, `/notebooks/<path>`, can be bookmarked and shared on the same machine;
- **rooms for the notebooks of the directory**, when the Jupyter server `server` starts has them: install `jupyter-server-nbmodel` in the same Python environment (`pip install jupyter-server-nbmodel`) and start `server` again. A notebook of the directory is then edited in the room that Jupyter server keeps for its path, and saved to its file by the room about a second after each change: the page shows **Saved by its room** in place of Save, and writes nothing itself. Without it, nothing changes: the notebook is read from its file and written by Save;
- **Split view**, a switch in the header once you are signed in to Datalayer and a notebook is open: the notebook beside itself, each side on its own connection to the notebook's room, so you see alone what two people editing together see of each other — what is typed on one side shows on the other with its caret and its selection, and each side lists two people (you, twice). The second side has no kernel and no Save: run cells on the first side, their outputs show on both. The switch is disabled, and says why when you hover it, for a notebook in no room: an example, or a notebook of the directory when the Jupyter server has no rooms (`This Jupyter server does not serve notebook rooms: install jupyter-server-nbmodel.`). Switched off, the second side is closed and its connection with it;
- **a kernel in your browser** for the notebooks of the directory: each one runs on Pyodide (Python compiled to WebAssembly, by JupyterLite), started in the page when the notebook opens. Its code does not reach your machine, so it reads no file beside the notebook; the packages Pyodide ships (`numpy`, `pandas`, `matplotlib` and others) load when a cell imports them, from the network the first time;
- **a kernel on your machine** for the notebooks of a space: `server` starts a Jupyter server in the directory, on a free local port with a token made for the run (the terminal shows `Starting Jupyter in <directory>…` beside an animated runner until it answers, and the command stops with the reason when it does not within 60 seconds), and stops it when you stop the command;
- **an AI agent** beside the notebook (the round button, bottom right): once you sign in to Datalayer, ask it to explain a notebook, add or change cells, run them, or create a new notebook. It works through the same notebook tools as the other Jupyter React hosts (read, insert, update, delete and run cells, execute code), on the notebook you have open, and saves the notebook once a change you asked for is done. Its model is reached through the Datalayer AI inference service, and the chat's footer has a **model menu**: the models that service routes (Claude on Bedrock, Qwen on Alibaba), opening on the agent's own; the one picked answers the next message, on your account's credits;
- **an MCP server for the agent**, at `/mcp` of the same address: a [reactor MCP server](https://github.com/datalayer/reactor/tree/main/apps/mcp-server) whose tools work on the files of the directory: `list_files` (a folder's files and folders), `read_file` (a UTF-8 text file, up to 1 MB) and `write_file` (creates a file, with its folders, or replaces it whole: a new file is written at once, and replacing one that already exists asks you first, in the chat — nothing is written until you approve); there is no delete. Every path is read from the directory, and one that leads out of it (`..`, an absolute path elsewhere, a symbolic link pointing away) is refused with the reason. The agent changes the open notebook with the notebook tools, so the page shows it, and uses the file tools for your other files (data, scripts, notes). The terminal prints where it is and its tools, and the page reads it from `GET /config` (`mcp_server`). The tools write as you, so the MCP server answers this machine's own page only;
- **the theme chooser** in the header (color mode and theme), the **command palette** on `Ctrl+K`, which lists every notebook command, and the **plugins** list in the sidebar, where any part of the page can be switched off.

The other commands: `jupyter-react ls` lists the notebooks `server` would show, and `jupyter-react about` says the version. Installed beside the Datalayer CLI, the same commands are `datalayer notebooks server`, `datalayer notebooks ls` and `datalayer notebooks about`.

Options of `server`: `--port` (8796 by default), `--host` (`127.0.0.1`), `--no-open` (do not open a browser), `--no-ui` (only the API). The kernels' Jupyter server listens on `127.0.0.1` only, so open the page on the machine that runs the command. `DATALAYER_AI_INFERENCE_URL` points the agent at another inference service.

The interface is a [Reactor](https://github.com/datalayer/reactor) shell: the notebooks part is the `NotebooksPlugin` exported as `@datalayer/jupyter-react/plugin`, which any Reactor host can mount with `configurePlugin(NotebooksPlugin, { backendUrl, jupyter: { url, token } })`; a host that knows who is signed in adds `collaboration` (`{ user, datalayer, subscribe }`), which joins the rooms as that person and opens the rooms of their spaces, and draws the split view with the plugin's `SplitViewToggle`, `SplitView` and `NotebookSecondPane`. The interface itself lives in [`app/`](./app); `npm run build` there writes it to `share/datalayer/reactor/apps/jupyter-react`, where the command and the wheel find it.

## Releases

Jupyter React is released in [Npm.js](https://www.npmjs.com/package/@datalayer/jupyter-react) and [PyPI](https://pypi.org/project/jupyter-react).

## Development

### Running Examples

This package includes multiple example applications demonstrating various Jupyter React components. You can run these examples using either **Vite** (recommended) or **Webpack**.

#### Using Vite (Recommended)

Vite provides faster development server startup and hot module replacement (HMR).

```bash
# Install dependencies
npm install

# Start development server (default example: Notebook2Actions)
npm run dev:vite

# Or use these alternative commands
npm run start:vite              # Same as dev:vite
npm run start-local:vite        # Use local Jupyter server (http://localhost:8686)
npm run start-noconfig:vite     # Run without config
npm run build:vite              # Production build
npm run preview:vite            # Preview production build
```

The dev server runs on http://localhost:3208.

To run a different example, edit the entry point in `index.html`:

```html
<script type="module" src="/src/examples/YourExample.tsx"></script>
```

#### Using Webpack

Webpack is still available for backward compatibility.

```bash
# Start development server
npm run start:webpack

# Or use these alternative commands
npm run start-local:webpack     # Use local Jupyter server
npm run start-noconfig          # Run without config (webpack)
npm run build:webpack           # Production build with webpack
```

### Available Examples

The following examples are available in `src/examples/`:

- **Notebook2Actions** - Notebook with action bar controls
- **Cell** / **CellLite** - Single cell examples
- **Notebook** / **NotebookLite** - Full notebook examples
- **Console** / **ConsoleLite** - Console examples
- **IPyWidgets** - IPyWidgets integration
- **JupyterLabApp** - Full JupyterLab application
- **Terminal** - Terminal component
- And many more...

### Building the Library

```bash
# Build TypeScript library
npm run build:lib

# Full build (resources + TypeScript + webpack)
npm run build

# Production build
npm run build:prod
```
