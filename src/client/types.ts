/** Public TypeScript surface for the reactions client. */

/** A single reaction edge as returned by {@link Reactions.reactors}. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- published interface; a type alias would drop declaration merging for consumers
export interface ReactionView {
  /** The opaque host subject reference that placed the reaction. */
  authorRef: string;
  /** Absolute ms timestamp the edge was created (server clock). */
  createdAt: number;
  /** The reaction kind (host-defined: an emoji, `"up"`/`"down"`, `"like"`). */
  kind: string;
  /** The opaque host resource reference the reaction is on. */
  resourceRef: string;
}

/** A per-kind tally returned by {@link Reactions.counts}. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- published interface; a type alias would drop declaration merging for consumers
export interface KindCount {
  /** The number of distinct subjects that reacted with this kind. */
  count: number;
  /** The reaction kind. */
  kind: string;
}

/** The outcome of a toggle {@link Reactions.react} call. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- published interface; a type alias would drop declaration merging for consumers
export interface ReactResult {
  /** Which side of the toggle ran. */
  action: "added" | "removed";
  /** Whether the subject now holds the edge (true after add, false after remove). */
  reacted: boolean;
}

/** Construction options for the {@link Reactions} client. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- published interface; a type alias would drop declaration merging for consumers
export interface ReactionsOptions {
  /**
   * Optional allowlist of permitted reaction `kind` values. When set, `react`
   * throws before calling the component if `kind` is not in the list — the
   * host pins its reaction vocabulary (e.g. `["up", "down"]` or a fixed emoji
   * set). `unreact` is not checked, so edges of a dropped kind stay removable.
   * Omit to accept any freeform `kind`.
   */
  allowedKinds?: readonly string[];
}
