import type { PaginationOptions } from "convex/server";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import type { Doc } from "./_generated/dataModel.js";
import { query } from "./_generated/server.js";
import { tallyEdges } from "./tally.js";
import { kindCount, reactionView } from "./validators.js";

const MAX_PAGE_SIZE = 1000;

function assertMaximumRowsRead(maximumRowsRead: number | undefined): void {
  if (
    maximumRowsRead !== undefined &&
    (!Number.isFinite(maximumRowsRead) ||
      !Number.isInteger(maximumRowsRead) ||
      maximumRowsRead < 1)
  ) {
    throw new ConvexError({
      code: "INVALID_PAGE_SIZE",
      message:
        "paginationOpts.maximumRowsRead must be a positive finite integer",
    });
  }
}

function boundedPaginationOptions(
  paginationOpts: PaginationOptions,
): PaginationOptions {
  const { maximumRowsRead, numItems } = paginationOpts;
  if (
    !Number.isFinite(numItems) ||
    !Number.isInteger(numItems) ||
    numItems < 1 ||
    numItems > MAX_PAGE_SIZE
  ) {
    throw new ConvexError({
      code: "INVALID_PAGE_SIZE",
      message: `paginationOpts.numItems must be an integer between 1 and ${MAX_PAGE_SIZE}`,
    });
  }
  assertMaximumRowsRead(maximumRowsRead);
  return {
    ...paginationOpts,
    maximumRowsRead: Math.min(maximumRowsRead ?? MAX_PAGE_SIZE, MAX_PAGE_SIZE),
  };
}

/** Project a stored reaction row to its public view (drops internal fields). */
function view(row: Doc<"reactions">) {
  return {
    authorRef: row.authorRef,
    createdAt: row.createdAt,
    kind: row.kind,
    resourceRef: row.resourceRef,
  };
}

/**
 * Reactions per `kind` on one resource, sorted by `kind`. Reads the stored
 * `reactionCounts` tally rows, or counts edges for a resource written before
 * tallies existed.
 */
export const counts = query({
  args: { resourceRef: v.string() },
  handler: async (ctx, args) => {
    const tallies = await ctx.db
      .query("reactionCounts")
      .withIndex("by_resource_kind", (q) =>
        q.eq("resourceRef", args.resourceRef),
      )
      .collect();
    const rows =
      tallies.length > 0
        ? tallies
        : [...(await tallyEdges(ctx, args.resourceRef))].map(
            ([kind, count]) => ({
              count,
              kind,
            }),
          );
    // Sort by kind for a stable, deterministic order. `localeCompare` is a
    // single expression (no comparator branch), so coverage stays exact.
    return rows
      .map(({ count, kind }) => ({ count, kind }))
      .sort((a, b) => a.kind.localeCompare(b.kind));
  },
  returns: v.array(kindCount),
});

/**
 * Whether a subject holds a `(authorRef, resourceRef, kind)` reaction edge. A
 * unique point read over `by_author_resource_kind` — the per-subject toggle
 * state the host renders next to a reaction control.
 */
export const hasReacted = query({
  args: {
    authorRef: v.string(),
    kind: v.string(),
    resourceRef: v.string(),
  },
  handler: async (ctx, args) => {
    const edge = await ctx.db
      .query("reactions")
      .withIndex("by_author_resource_kind", (q) =>
        q
          .eq("authorRef", args.authorRef)
          .eq("resourceRef", args.resourceRef)
          .eq("kind", args.kind),
      )
      .unique();
    return edge !== null;
  },
  returns: v.boolean(),
});

/**
 * Every reaction kind a subject placed on one resource (their own reaction
 * state across kinds), via the `by_author_resource_kind` prefix. Returns the
 * list of `kind` strings sorted by `kind` with `localeCompare`, the same order as
 * `counts`; empty when the subject has not reacted to the resource.
 */
export const myReactions = query({
  args: { authorRef: v.string(), resourceRef: v.string() },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("reactions")
      .withIndex("by_author_resource_kind", (q) =>
        q.eq("authorRef", args.authorRef).eq("resourceRef", args.resourceRef),
      )
      .collect();
    return rows.map((row) => row.kind).sort((a, b) => a.localeCompare(b));
  },
  returns: v.array(v.string()),
});

/**
 * Page the subjects who reacted to `resourceRef` with one `kind`, oldest first
 * via the `by_resource_kind` index. Takes the standard Convex `paginationOpts`
 * and returns the standard paginated envelope (`page`, `isDone`,
 * `continueCursor`) so the host can list reactors reactively.
 */
export const reactors = query({
  args: {
    kind: v.string(),
    paginationOpts: paginationOptsValidator,
    resourceRef: v.string(),
  },
  handler: async (ctx, args) => {
    const paginationOpts = boundedPaginationOptions(args.paginationOpts);
    const result = await ctx.db
      .query("reactions")
      .withIndex("by_resource_kind", (q) =>
        q.eq("resourceRef", args.resourceRef).eq("kind", args.kind),
      )
      .order("asc")
      .paginate(paginationOpts);
    return { ...result, page: result.page.map(view) };
  },
  returns: v.object({
    continueCursor: v.string(),
    isDone: v.boolean(),
    page: v.array(reactionView),
    pageStatus: v.optional(
      v.union(
        v.literal("SplitRecommended"),
        v.literal("SplitRequired"),
        v.null(),
      ),
    ),
    splitCursor: v.optional(v.union(v.string(), v.null())),
  }),
});
