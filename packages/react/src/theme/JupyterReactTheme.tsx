/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import type { JSX } from 'react';
import React, {
  createContext,
  CSSProperties,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { BaseStyles, ThemeProvider } from '@primer/react';
import { IThemeManager } from '@jupyterlab/apputils';
import { ScrollbarStyles, setupPrimerPortals } from '@datalayer/primer-addons';
import { refreshJupyterLabPortalTheme } from './JupyterLabPortalTheme';
import { Colormode, JupyterLabCss, jupyterLabTheme } from '../theme';
import { ensureJupyterConfig, isServedByJupyterLab } from '../jupyter';
import { useJupyterReactStore } from '../state';

import '@primer/primitives/dist/css/functional/themes/light.css';
import '@primer/primitives/dist/css/functional/themes/dark.css';

// The Lumino ScrollBar widget's colours (a DataGrid's), by colour mode.
// Must be loaded alongside the theme since it relies on [data-color-mode].
import '../../style/base.css';

import '@primer/primitives/dist/css/base/typography/typography.css';
import '@primer/primitives/dist/css/functional/size/border.css';
import '@primer/primitives/dist/css/functional/size/breakpoints.css';
import '@primer/primitives/dist/css/functional/size/size-coarse.css';
import '@primer/primitives/dist/css/functional/size/size-fine.css';
import '@primer/primitives/dist/css/functional/size/size.css';
import '@primer/primitives/dist/css/functional/size/viewport.css';
import '@primer/primitives/dist/css/functional/typography/typography.css';

/**
 * The notebook's scrollbars, inside this theme: primer-addons' discreet one,
 * in the theme's colours (`ScrollbarStyles`).
 */
const NOTEBOOK_SCROLLBARS =
  '[data-color-mode] .jp-Notebook *, [data-color-mode] .jp-WindowedPanel-outer';

// Create context for colormode
const JupyterReactColormodeContext = createContext<Colormode | undefined>(
  undefined
);

// Hook to access the colormode from the context
export function useJupyterReactColormode(): Colormode {
  const colormode = useContext(JupyterReactColormodeContext);
  if (colormode === undefined) {
    throw new Error(
      'useJupyterReactColormode must be used within a JupyterReactTheme provider'
    );
  }
  return colormode;
}

export type IJupyterLabThemeProps = {
  colormode?: Colormode;
  loadJupyterLabCss?: boolean;
  theme?: Record<string, any>;
  /**
   * Whether to wrap children in Primer BaseStyles.
   * Disable this when an outer provider already applies BaseStyles
   * (e.g. DatalayerThemeProvider) to avoid resetting font tokens.
   */
  useBaseStyles?: boolean;
  /**
   * Base styles
   */
  baseStyles?: CSSProperties;
  /**
   * Background color override. When provided, this replaces the default
   * `var(--bgColor-default)` so each theme can set its own background.
   */
  backgroundColor?: string;
};

/**
 * ThemeProvider component changing color mode with JupyterLab theme
 * if embedded in Jupyter or with the browser color scheme preference.
 */
export function JupyterReactTheme(
  props: React.PropsWithChildren<IJupyterLabThemeProps>
): JSX.Element {
  const {
    children,
    colormode: colormodeProps = 'light',
    loadJupyterLabCss = true,
    theme = jupyterLabTheme,
    useBaseStyles = true,
    backgroundColor,
    ...rest
  } = props;
  const {
    colormode: colormodeFromStore,
    setColormode: setColormodeStore,
    setBackgroundColor: setBackgroundColorStore,
    jupyterLabAdapter,
  } = useJupyterReactStore();
  const hasColormodeProp = 'colormode' in props;

  // Resolve 'auto' → actual OS preference ('light' or 'dark').
  const resolveColormode = (cm: Colormode): 'light' | 'dark' => {
    if (cm === 'auto') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
    }
    return cm;
  };

  /*
   * Detect JupyterLab synchronously, without touching anything.
   *
   * It used to ask `loadJupyterConfig()`, on the stated grounds that the call
   * "only reads the DOM". It does not: it rebuilds the module configuration
   * and writes `baseUrl` and `wsUrl` into the shared `PageConfig`. So every
   * render of this theme quietly repointed the whole page at the server named
   * in `jupyter-config-data` — which broke an in-page JupyterLite kernel that
   * had pointed the page at its own origin moments earlier, with cells that
   * ran into silence and no error anywhere to say why.
   *
   * `isServedByJupyterLab` answers the same question and writes nothing.
   */
  const [inJupyterLab] = useState(() => {
    /*
     * Building the configuration is the half of `loadJupyterConfig` that was
     * always wanted here. Removing that call to stop it repointing the page
     * also stopped the singleton being built — and nothing else in this
     * package builds it, so four accessors began throwing. `ensureJupyterConfig`
     * writes nothing to `PageConfig`.
     */
    ensureJupyterConfig();
    return isServedByJupyterLab();
  });
  /**
   * Whether a JupyterLab of this page has applied a theme.
   *
   * The theme manager states what it applied on the body of the document —
   * `data-jp-theme-light` and `data-jp-theme-name` — and restates it on every
   * change. That is the whole signal, and it asks nothing of the application:
   * a view rendered by an extension has no application object at hand, and
   * the one it can read from the store arrives whenever the plugin that puts
   * it there happens to activate. It is also what says the `--jp-*` variables
   * of the page belong to JupyterLab and must not be written over.
   */
  const jupyterLabColormode = (): 'light' | 'dark' | undefined => {
    const light = document.body.dataset.jpThemeLight;
    if (light === undefined) {
      return undefined;
    }
    return light === 'false' ? 'dark' : 'light';
  };
  const [jupyterLabThemed, setJupyterLabThemed] = useState(
    () => jupyterLabColormode() !== undefined
  );

  // Determine the effective colormode:
  // - If a colormode prop is passed, it takes priority (external control)
  // - Otherwise, follow the Zustand store (internal/store control)
  // Then resolve 'auto' to the actual OS preference.
  const effectiveColormode = resolveColormode(
    hasColormodeProp ? colormodeProps : colormodeFromStore
  );
  const [colormode, setColormode] = useState(effectiveColormode);

  /*
   * Whether this theme sits inside another one.
   *
   * Primer draws every overlay of the page under ONE portal root, and this
   * provider used to write its mode on that root whenever it mounted. That is
   * right for the theme at the top of a page and wrong for every other: the
   * cell sidebars are each a React root of their own inside the notebook, they
   * carry no `colormode`, and "no colormode, no JupyterLab" meant "follow the
   * operating system" — so each sidebar that mounted wrote the OS preference
   * over the mode the application had chosen, and the next menu came up in
   * the wrong colour.
   *
   * A nested theme follows the themed element above it and writes nothing
   * shared. Read from the DOM rather than from React context, because the
   * sidebars are separate React trees: what they share with the page is the
   * document. `undefined` until measured, so nothing global runs on a guess.
   */
  const sentinel = useRef<HTMLSpanElement>(null);
  const [themedAncestor, setThemedAncestor] = useState<
    Element | null | undefined
  >(undefined);
  /*
   * Whether ANOTHER JupyterReactTheme is above this one.
   *
   * Not the same as `nested`: any themed element counts for that, a Primer
   * provider of the host page included, and the notebook editor of a web
   * application sits in the theme of that application while being the only
   * JupyterReactTheme of the page — the one whose mode, background and
   * JupyterLab theme are the page's. Below another JupyterReactTheme it is
   * not: the outer one owns what is shared — the mode and the background of
   * the store, the theme of JupyterLab and its stylesheets, the notebooks of
   * the whole document — and this one styles its own subtree only.
   *
   * A chat or an editor rendered inside a JupyterLab that is itself under a
   * JupyterReactTheme used to impose its own theme on all of it: JupyterLab's
   * theme was set back on every render of it, the menus stayed in the old
   * mode, and every notebook of the page took its background.
   *
   * `undefined` until measured: nothing shared is written on a guess.
   */
  const [underAnotherTheme, setUnderAnotherTheme] = useState<
    boolean | undefined
  >(undefined);
  useLayoutEffect(() => {
    const own = sentinel.current?.parentElement;
    setThemedAncestor(own?.parentElement?.closest('[data-color-mode]') ?? null);
    // Every JupyterReactTheme marks its element with a sentinel child.
    let under = false;
    for (let el = own?.parentElement ?? null; el; el = el.parentElement) {
      if (el.querySelector(':scope > [data-jupyter-react-theme-root]')) {
        under = true;
        break;
      }
    }
    setUnderAnotherTheme(under);
  }, []);
  const nested = themedAncestor != null;
  /** This theme owns the shared state: no other JupyterReactTheme is above. */
  const ownsShared = underAnotherTheme === false;
  /** What this theme's own notebook rule is scoped by, when it is scoped. */
  const [scopeId] = useState(
    () => `jrt-${Math.random().toString(36).slice(2, 10)}`
  );
  const notebookBackgroundRule = backgroundColor
    ? ownsShared
      ? `.jp-Notebook { background-color: ${backgroundColor} !important; }`
      : `[data-jupyter-react-theme-root="${scopeId}"] ~ * .jp-Notebook, [data-jupyter-react-theme-root="${scopeId}"] ~ .jp-Notebook { background-color: ${backgroundColor} !important; }`
    : undefined;

  // Keep a ref to track if we've synced the prop to the store to avoid
  // redundant store updates that trigger re-renders.
  const syncedRef = useRef(false);

  // Sync prop → local state when prop changes (always resolve 'auto')
  useEffect(() => {
    if (nested && !hasColormodeProp) {
      // The element above decides; see `followAncestor` below.
      return;
    }
    const resolved = resolveColormode(
      hasColormodeProp ? colormodeProps : colormodeFromStore
    );
    if (colormode !== resolved) {
      setColormode(resolved);
    }
  }, [colormodeFromStore, colormode, colormodeProps, hasColormodeProp, nested]);

  // Sync prop → store (so children reading the store directly also get the right value)
  // Store the resolved value, not 'auto'. Use useLayoutEffect so the store is
  // updated before the first paint, avoiding an initial 'light' flash without
  // performing a setState during render (which causes a React warning when an
  // ancestor subscribes to the same store).
  useLayoutEffect(() => {
    if (!hasColormodeProp || !ownsShared) {
      return;
    }
    const resolved = resolveColormode(colormodeProps);
    if (colormodeFromStore !== resolved) {
      setColormodeStore(resolved);
    }
    syncedRef.current = true;
  }, [
    colormodeFromStore,
    colormodeProps,
    hasColormodeProp,
    ownsShared,
    setColormodeStore,
  ]);

  // Sync backgroundColor prop → store so notebook extensions (sidebars, etc.)
  // can read it from the store and render with the same background.
  // The owner only: a theme below another one colours its own subtree.
  useEffect(() => {
    if (!ownsShared) {
      return;
    }
    setBackgroundColorStore(backgroundColor);
  }, [backgroundColor, ownsShared, setBackgroundColorStore]);

  /**
   * Follow the color mode of the surroundings, or impose the one asked for.
   *
   * Three cases, in this order:
   *
   * - a `colormode` property is given: it wins, and JupyterLab is told about
   *   it — leaving its theme alone would keep the `--jp-*` variables of the
   *   other one;
   * - the page is a JupyterLab, or holds one: its theme rules, and every
   *   change of it is followed — through what the theme manager states on the
   *   body, which is there whether or not this page can reach the plugin that
   *   provides the manager, and whenever that plugin activated;
   * - neither: the preference of the operating system.
   *
   * The resolved mode is written to the store, which is what the components
   * rendered outside of this provider — the views of an extension, the
   * portals of Primer — read.
   */
  useEffect(() => {
    if (themedAncestor === undefined) {
      // Not measured yet: the first layout effect above runs before this.
      return undefined;
    }
    let disconnect: (() => void) | undefined;

    /*
     * The overlays of the page are not turned into JupyterLab ones here.
     *
     * Primer draws every overlay of the document under ONE root, so what is
     * written on it is written for the whole page — and this provider is
     * mounted by whoever shows a notebook, which is not the same thing as
     * the page being a JupyterLab. A web application showing a notebook
     * among its own pages had its own menus and its own dialogs repainted
     * in the theme of JupyterLab, and left that way. A JupyterLab asks for
     * that bridge from its entry point instead; what is said here is only
     * that a themed view has rendered — the moment the rules the bridge
     * copies are written — which does nothing at all on a page that never
     * asked for it. See `JupyterLabPortalTheme`.
     */
    const applyColormode = (resolved: 'light' | 'dark') => {
      setColormode(resolved);
      if (nested) {
        // Nothing shared: the theme above owns the store and the portals.
        return;
      }
      if (colormodeFromStore !== resolved) {
        setColormodeStore(resolved);
      }
      setupPrimerPortals(resolved);
      refreshJupyterLabPortalTheme();
    };
    /*
     * Inside another theme: wear its mode, and keep wearing it as it changes.
     * The attribute is what every provider writes on its element, whichever
     * package it comes from, and it is rewritten on every toggle.
     */
    const followAncestor = (ancestor: Element): (() => void) => {
      const apply = () => {
        const mode = ancestor.getAttribute('data-color-mode');
        setColormode(
          mode === 'dark' || mode === 'night'
            ? 'dark'
            : mode === 'light' || mode === 'day'
              ? 'light'
              : resolveColormode('auto')
        );
      };
      const observer = new MutationObserver(apply);
      observer.observe(ancestor, {
        attributes: true,
        attributeFilter: ['data-color-mode'],
      });
      apply();
      return () => observer.disconnect();
    };
    const followSystem = (): (() => void) => {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const colorSchemeFromMedia = ({ matches }: { matches: boolean }) => {
        applyColormode(matches ? 'dark' : 'light');
      };
      colorSchemeFromMedia({ matches: media.matches });
      media.addEventListener('change', colorSchemeFromMedia);
      return () => {
        media.removeEventListener('change', colorSchemeFromMedia);
      };
    };
    const followJupyterLab = (): (() => void) => {
      let stopFollowingSystem: (() => void) | undefined;
      const apply = () => {
        const resolved = jupyterLabColormode();
        if (!resolved) {
          return;
        }
        setJupyterLabThemed(true);
        stopFollowingSystem?.();
        stopFollowingSystem = undefined;
        applyColormode(resolved);
      };
      // The attributes of the body, not the theme manager: what the theme
      // manager applied is on the body whether or not this page can reach the
      // plugin that provides it, and it is rewritten on every change.
      const observer = new MutationObserver(apply);
      observer.observe(document.body, {
        attributes: true,
        attributeFilter: ['data-jp-theme-light', 'data-jp-theme-name'],
      });
      apply();
      if (!jupyterLabColormode()) {
        // The application has not themed itself yet — the preference of the
        // system stands in until it does, and gives way when it does.
        stopFollowingSystem = followSystem();
      }
      return () => {
        observer.disconnect();
        stopFollowingSystem?.();
      };
    };
    const themeManagerOf = (): IThemeManager | undefined =>
      (jupyterLabAdapter?.service(
        '@jupyterlab/apputils-extension:themes'
      ) as IThemeManager | null) ?? undefined;

    if (hasColormodeProp) {
      // The property wins, and JupyterLab is told about it — leaving its theme
      // alone would keep the `--jp-*` variables of the other one.
      const resolved = resolveColormode(colormodeProps);
      const desiredTheme =
        resolved === 'dark' ? 'JupyterLab Dark' : 'JupyterLab Light';
      const themeManager = ownsShared ? themeManagerOf() : undefined;
      if (themeManager && themeManager.theme !== desiredTheme) {
        themeManager.setTheme(desiredTheme).catch(() => {
          /* swallow — best effort */
        });
      }
      if (!nested) {
        setupPrimerPortals(resolved);
        refreshJupyterLabPortalTheme();
      }
      if (!jupyterLabAdapter && colormodeProps === 'auto') {
        disconnect = followSystem();
      }
    } else if (themedAncestor) {
      // No mode asked for, and a themed element above: its mode is the one.
      disconnect = followAncestor(themedAncestor);
    } else if (inJupyterLab || jupyterLabThemed || jupyterLabAdapter) {
      // The page is a JupyterLab, or holds one: its theme rules, and every
      // change of it is followed.
      disconnect = followJupyterLab();
    } else {
      disconnect = followSystem();
    }
    return () => {
      disconnect?.();
    };
  }, [
    inJupyterLab,
    jupyterLabAdapter,
    jupyterLabThemed,
    hasColormodeProp,
    colormodeProps,
    colormodeFromStore,
    setColormodeStore,
    themedAncestor,
    nested,
    ownsShared,
  ]);
  return (
    <JupyterReactColormodeContext.Provider value={colormode}>
      {loadJupyterLabCss && (
        <JupyterLabCss
          colormode={colormode}
          // When an explicit colormode prop is provided, force theme-link
          // management even if a JupyterLabAdapter is present — otherwise the
          // server-loaded JupyterLab theme variables would override our
          // requested colormode.
          manageThemeLinks={
            (hasColormodeProp && underAnotherTheme !== true) ||
            !(jupyterLabAdapter || inJupyterLab || jupyterLabThemed)
          }
        />
      )}
      <ThemeProvider
        colorMode={colormode}
        theme={theme}
        dayScheme="light"
        nightScheme="dark"
      >
        {useBaseStyles ? (
          <BaseStyles
            style={{
              backgroundColor: backgroundColor ?? 'var(--bgColor-default)',
              color: 'var(--fgColor-default)',
              fontSize: 'var(--text-body-size-medium)',
            }}
            {...rest}
          >
            {/* Marks this theme's own element; see `themedAncestor`. */}
            <span
              ref={sentinel}
              hidden
              data-jupyter-react-theme-root={scopeId}
            />
            {notebookBackgroundRule && <style>{notebookBackgroundRule}</style>}
            <ScrollbarStyles selector={NOTEBOOK_SCROLLBARS} />
            {children}
          </BaseStyles>
        ) : (
          <div
            style={{
              backgroundColor: backgroundColor ?? 'var(--bgColor-default)',
              color: 'var(--fgColor-default)',
              fontSize: 'var(--text-body-size-medium)',
            }}
          >
            <span
              ref={sentinel}
              hidden
              data-jupyter-react-theme-root={scopeId}
            />
            {notebookBackgroundRule && <style>{notebookBackgroundRule}</style>}
            <ScrollbarStyles selector={NOTEBOOK_SCROLLBARS} />
            {children}
          </div>
        )}
      </ThemeProvider>
    </JupyterReactColormodeContext.Provider>
  );
}

export default JupyterReactTheme;
