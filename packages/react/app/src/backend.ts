/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/** Where `jupyter-react server` is: this origin, unless the build said otherwise (development). */
export const BACKEND_URL: string =
  __JUPYTER_REACT_BACKEND_URL__ || window.location.origin;
