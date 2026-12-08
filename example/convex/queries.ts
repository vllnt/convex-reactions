import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";

import { Reactions } from "../../src/client/index.js";

import { components } from "./_generated/api.js";
import { query } from "./_generated/server.js";

/**
 * Host-app wrappers. The host owns auth: resolve identity here, then pass opaque
 * `authorRef` / `resourceRef` strings and a `kind` into the client. Time is
 * server-sourced inside the component — there is no `createdAt` override.
 */
const reactions = new Reactions(components.reactions);

/** A second client on the named `votes` mount — proves mount-safe isolation. */
const votes = new Reactions(components.votes);

const reactionView = v.object({
  authorRef: v.string(),
  createdAt: v.number(),
  kind: v.string(),
  resourceRef: v.string(),
});

const paginated = v.object({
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
});

export const counts = query({
  args: { resourceRef: v.string() },
  handler: (ctx, a) => reactions.counts(ctx, a.resourceRef),
  returns: v.array(v.object({ count: v.number(), kind: v.string() })),
});

export const hasReacted = query({
  args: { authorRef: v.string(), kind: v.string(), resourceRef: v.string() },
  handler: (ctx, a) =>
    reactions.hasReacted(ctx, a.authorRef, a.resourceRef, a.kind),
  returns: v.boolean(),
});

export const myReactions = query({
  args: { authorRef: v.string(), resourceRef: v.string() },
  handler: (ctx, a) => reactions.myReactions(ctx, a.authorRef, a.resourceRef),
  returns: v.array(v.string()),
});

export const reactors = query({
  args: {
    kind: v.string(),
    paginationOpts: paginationOptsValidator,
    resourceRef: v.string(),
  },
  handler: (ctx, a) =>
    reactions.reactors(ctx, a.resourceRef, a.kind, a.paginationOpts),
  returns: paginated,
});

export const voteCounts = query({
  args: { resourceRef: v.string() },
  handler: (ctx, a) => votes.counts(ctx, a.resourceRef),
  returns: v.array(v.object({ count: v.number(), kind: v.string() })),
});

export const getBookmark = query({
  args: { resourceRef: v.string() },
  handler: async (ctx, { resourceRef }) => {
    const row = await ctx.db
      .query("bookmarks")
      .withIndex("by_resource", (q) => q.eq("resourceRef", resourceRef))
      .unique();
    return row?.label ?? null;
  },
  returns: v.union(v.null(), v.string()),
});
