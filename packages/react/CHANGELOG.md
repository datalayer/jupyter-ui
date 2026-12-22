# Changelog

<!-- <START NEW CHANGELOG ENTRY> -->

<!-- <END NEW CHANGELOG ENTRY> -->

## 0.9.7

### Changed

- The command that serves the notebooks of a directory is now `jupyter-react server` (and `datalayer notebooks server` in the Datalayer CLI); `serve` is gone.
- While its Jupyter server starts, `jupyter-react server` shows `Starting Jupyter in <directory>…` beside an animated runner, cleared once Jupyter answers; off a terminal (a pipe, CI) it prints the line once.
