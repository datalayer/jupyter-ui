# AGENTS.md

Guidance for coding agents working in this repository.

## Overview

React components for Jupyter — notebooks, cells, consoles, outputs, terminals,
file browsers — usable outside JupyterLab. An npm workspaces monorepo run with
Lerna. Use npm, not yarn. Node >= 20 (`nvm use` reads `.nvmrc`).

| Path                         | What it is                                                 |
| ---------------------------- | ---------------------------------------------------------- |
| `packages/react`             | `@datalayer/jupyter-react`, the components                 |
| `packages/embed`             | `@datalayer/jupyter-embed`, the components in any web page |
| `packages/docusaurus-plugin` | `@datalayer/jupyter-docusaurus-plugin`                     |
| `storybook/`                 | the Storybook                                              |
| `examples/`                  | Vite and Docusaurus example apps                           |
| `docs/`                      | the documentation site                                     |

## Commands

```bash
npm install && npm run build

npm run jupyter:server        # local Jupyter server, port 8686
npm run storybook             # Storybook, port 6006
npm run jupyter:ui:vite       # also :docusaurus

# in packages/react — the examples, on port 3208
npm run start                 # against the public Datalayer OSS server
npm run start-local           # against the local server (starts it too)

npm test                      # every package's tests
npm run check                 # format check, lint, type-check
npm run check:fix             # format, lint --fix, type-check
```

Run `npm run check:fix` after changes.

## Key facts

- **Which example runs:** `ENTRY` in `packages/react/entries.js`, shared by
  webpack and Vite. The default, `./src/examples/Examples`, picks one at runtime.
- **Local server:** `dev/config/jupyter_server_config.py`. Its token is the
  public demo token
  `60c1661cc408f978c309d04157af55c9588ff9557c9380e4fb50785750703da6`, which
  `packages/react/public/index-local.html` also carries.
- **Collaboration:** Loro is the default backend, Yjs is selectable. Loro needs
  `pip install jupyter-server-nbmodel` (its default backend is Loro); Yjs needs
  `pip install jupyter-collaboration` (the dev config already sets
  `c.LabApp.collaborative = True`) and, with `jupyter-server-nbmodel`,
  `--Extension.collaboration_backend=yjs`. The examples
  `NotebookCollaborationLoro` and `NotebookCollaborationYjs` show two people in
  one notebook. In code:

  ```tsx
  const provider = createCollaborationProvider({ path: 'notebook.ipynb' }); // Loro
  const provider = createCollaborationProvider({
    backend: 'yjs',
    path: 'notebook.ipynb',
  });
  <Notebook collaborationProvider={provider} path="notebook.ipynb" />;
  ```

- **Keep `@datalayer/jupyter-react` free of platform styling.** Consumers such as
  the VS Code extension override its CSS and pass callbacks, e.g.
  `KernelActionMenu`'s `onClearOutputs`.
- **Dependency direction:** the Lexical editor (`@datalayer/docs`, formerly
  `jupyter-lexical`, now in its own repository, datalayer/docs) depends on
  `jupyter-react`, never the reverse: Lexical stays out of jupyter-react's bundle.
