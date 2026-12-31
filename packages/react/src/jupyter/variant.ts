/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Which notebook semantics a kernel, and the components on it, follow.
 *
 * `jupyter` is the default and the only variant this module knows: a cell
 * runs when asked, and only that cell. Any other variant is *registered*
 * (`registerVariant`) by the code that provides it, before a component asks
 * for it; a variant nobody registered is refused at once. A registered
 * variant is reactive: it gives, for a kernel connection, the graph that
 * says which cells re-run after one ran.
 *
 * Nothing here imports a variant's implementation, so an application that
 * registers none carries none.
 *
 * @module jupyter/variant
 */

import type { Kernel as JupyterKernel } from '@jupyterlab/services';

/** `jupyter`, or the name a variant was registered under. */
export type JupyterVariant = 'jupyter' | (string & {});

/** The variant something runs with when none was said. */
export const DEFAULT_VARIANT: JupyterVariant = 'jupyter';

/** What a reactive graph says about a cell it was given. */
export type ReactiveRegistration = {
  cell: string;
  /** Names the cell defines. */
  defs?: string[];
  /** Names the cell refers to. */
  refs?: string[];
  /** Names this cell defines that another cell defines too. */
  conflicts?: string[];
  /** Whether the cell is part of a dependency cycle. */
  cycle?: boolean;
  /** Set when the source does not parse; the cell is then not in the graph. */
  error?: string;
};

/** How a registered cell runs itself again, without reacting further. */
export type ReactiveRunner = () => Promise<unknown>;

/**
 * The cells registered on one kernel connection and how they re-run each
 * other. One per connection, shared by every component on the kernel.
 */
export interface IReactiveGraph {
  /** Whether dependents are being re-run right now. */
  readonly reacting: boolean;
  /** Register a cell's source; answers its names, or its parse error. */
  register(cellId: string, code: string): Promise<ReactiveRegistration>;
  /** Forget a cell: nothing reacts to it, and it reacts to nothing. */
  remove(cellId: string): Promise<void>;
  /** How `cellId` runs itself again; what `react` calls. */
  bindRunner(cellId: string, runner: ReactiveRunner): void;
  unbindRunner(cellId: string): void;
  /** Run the cells that depend on `cellId`, in order; answers the ids that ran. */
  react(cellId: string): Promise<string[]>;
}

/** What a variant brings. */
export type VariantDefinition = {
  /** The reactive graph of a kernel connection, the same one at each call. */
  reactive: (connection: JupyterKernel.IKernelConnection) => IReactiveGraph;
};

const variants = new Map<string, VariantDefinition>();

/**
 * Make a variant known under a name. Registering the same definition again
 * changes nothing; another definition under a taken name is refused.
 */
export function registerVariant(
  name: string,
  definition: VariantDefinition
): void {
  if (name === DEFAULT_VARIANT) {
    throw new Error(`"${DEFAULT_VARIANT}" is the default variant.`);
  }
  const known = variants.get(name);
  if (known && known !== definition) {
    throw new Error(`The variant "${name}" is already registered.`);
  }
  variants.set(name, definition);
}

/** The names registered, without the default. */
export const registeredVariants = (): string[] => Array.from(variants.keys());

/** Refuse a variant that is neither the default nor registered. */
export function assertVariant(variant?: JupyterVariant): void {
  if (
    variant !== undefined &&
    variant !== DEFAULT_VARIANT &&
    !variants.has(variant)
  ) {
    throw new Error(
      `The variant "${variant}" is not registered: the entry point that provides it registers it (registerVariant) before a component uses it.`
    );
  }
}

/** Whether a variant re-runs dependents on its own. */
export const isReactiveVariant = (variant?: JupyterVariant): boolean => {
  assertVariant(variant);
  return variant !== undefined && variant !== DEFAULT_VARIANT;
};

/**
 * The reactive graph a variant keeps on a kernel connection; `undefined`
 * for the default variant, which has none.
 */
export function reactiveGraph(
  variant: JupyterVariant | undefined,
  connection: JupyterKernel.IKernelConnection
): IReactiveGraph | undefined {
  if (!isReactiveVariant(variant)) {
    return undefined;
  }
  return variants.get(variant as string)!.reactive(connection);
}
