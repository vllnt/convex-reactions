import type { MutationCtx, QueryCtx } from "./_generated/server.js";

export async function tallyEdges(
  ctx: QueryCtx,
  resourceRef: string,
): Promise<Map<string, number>> {
  const rows = await ctx.db
    .query("reactions")
    .withIndex("by_resource_kind", (q) => q.eq("resourceRef", resourceRef))
    .collect();
  const tally = new Map<string, number>();
  for (const row of rows) {
    tally.set(row.kind, (tally.get(row.kind) ?? 0) + 1);
  }
  return tally;
}

/**
 * Whether the resource predates the stored counters: it has no counter row of
 * any kind but has reaction edges.
 */
async function hasUntrackedEdges(
  ctx: MutationCtx,
  resourceRef: string,
): Promise<boolean> {
  const tracked = await ctx.db
    .query("reactionCounts")
    .withIndex("by_resource_kind", (q) => q.eq("resourceRef", resourceRef))
    .first();
  if (tracked !== null) {
    return false;
  }
  const legacyEdge = await ctx.db
    .query("reactions")
    .withIndex("by_resource_kind", (q) => q.eq("resourceRef", resourceRef))
    .first();
  return legacyEdge !== null;
}

export async function adjustCount(
  ctx: MutationCtx,
  edge: { kind: string; resourceRef: string },
  delta: -1 | 1,
): Promise<void> {
  const { kind, resourceRef } = edge;
  const counter = await ctx.db
    .query("reactionCounts")
    .withIndex("by_resource_kind", (q) =>
      q.eq("resourceRef", resourceRef).eq("kind", kind),
    )
    .unique();
  if (counter !== null) {
    const count = counter.count + delta;
    await (count > 0
      ? ctx.db.patch("reactionCounts", counter._id, { count })
      : ctx.db.delete("reactionCounts", counter._id));
    return;
  }
  if (delta < 0) {
    return;
  }
  if (!(await hasUntrackedEdges(ctx, resourceRef))) {
    await ctx.db.insert("reactionCounts", { count: 1, kind, resourceRef });
  }
}
