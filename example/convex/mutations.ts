import { v } from "convex/values";

import { Reactions } from "../../src/client/index.js";

import { components } from "./_generated/api.js";
import { mutation } from "./_generated/server.js";

/**
 * Host-app wrappers. The host owns auth: resolve identity here, then pass opaque
 * `authorRef` / `resourceRef` strings and a `kind` into the client. Time is
 * server-sourced inside the component — there is no `createdAt` override.
 */
const reactions = new Reactions(components.reactions);

/** A second client on the named `votes` mount — proves mount-safe isolation. */
const votes = new Reactions(components.votes);

/**
 * A strict client pinned to an up/down vocabulary — proves the `allowedKinds`
 * boundary rejects an unknown kind before the component is called.
 */
const strict = new Reactions(components.reactions, {
  allowedKinds: ["up", "down"],
});

/** A client with an empty allowlist — proves `allowedKinds: []` rejects every react. */
const closed = new Reactions(components.reactions, { allowedKinds: [] });

const reactResult = v.object({
  action: v.union(v.literal("added"), v.literal("removed")),
  reacted: v.boolean(),
});

export const react = mutation({
  args: { authorRef: v.string(), kind: v.string(), resourceRef: v.string() },
  handler: (ctx, a) => reactions.react(ctx, a.authorRef, a.resourceRef, a.kind),
  returns: reactResult,
});

export const unreact = mutation({
  args: { authorRef: v.string(), kind: v.string(), resourceRef: v.string() },
  handler: (ctx, a) =>
    reactions.unreact(ctx, a.authorRef, a.resourceRef, a.kind),
  returns: v.boolean(),
});

/** Named-mount variants — prove a second instance is independent. */
export const voteUp = mutation({
  args: { authorRef: v.string(), resourceRef: v.string() },
  handler: (ctx, a) => votes.react(ctx, a.authorRef, a.resourceRef, "up"),
  returns: reactResult,
});

/** Strict-client variants — exercise the allowlist. */
export const reactStrict = mutation({
  args: { authorRef: v.string(), kind: v.string(), resourceRef: v.string() },
  handler: (ctx, a) => strict.react(ctx, a.authorRef, a.resourceRef, a.kind),
  returns: reactResult,
});

export const unreactStrict = mutation({
  args: { authorRef: v.string(), kind: v.string(), resourceRef: v.string() },
  handler: (ctx, a) => strict.unreact(ctx, a.authorRef, a.resourceRef, a.kind),
  returns: v.boolean(),
});

export const reactClosed = mutation({
  args: { authorRef: v.string(), kind: v.string(), resourceRef: v.string() },
  handler: (ctx, a) => closed.react(ctx, a.authorRef, a.resourceRef, a.kind),
  returns: reactResult,
});

/**
 * Host-side bookmark helper — writes the host's own `bookmarks` table, entirely
 * outside the component's sandbox, proving host/component table isolation.
 */
export const addBookmark = mutation({
  args: { label: v.string(), resourceRef: v.string() },
  handler: async (ctx, { label, resourceRef }) => {
    await ctx.db.insert("bookmarks", { label, resourceRef });
    return null;
  },
  returns: v.null(),
});
