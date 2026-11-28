import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api.js";
import schema from "./schema.js";

const modules = import.meta.glob("./**/*.ts");

const EMOJI = "😀";
const BIG_AUTHOR = "a".repeat(600);
const BIG_REF = "r".repeat(600);
const BIG_KIND = "k".repeat(200);

// Exact error data, so a changed message fails here before the docs drift.
const LONG_REF = {
  data: {
    code: "INVALID_REF",
    message: "authorRef and resourceRef must be at most 512 UTF-16 code units",
  },
};
const LONG_KIND = {
  data: {
    code: "INVALID_KIND",
    message: "kind must be at most 128 UTF-16 code units",
  },
};

function edge(authorRef: string, resourceRef: string, kind: string) {
  return { authorRef, resourceRef, kind, createdAt: 0 };
}

describe("edge size limits", () => {
  test("react rejects a new edge with an oversized ref or kind", async () => {
    const t = convexTest(schema, modules);
    await expect(
      t.mutation(api.mutations.react, {
        authorRef: "a".repeat(513),
        resourceRef: "p",
        kind: "like",
      }),
    ).rejects.toMatchObject(LONG_REF);
    await expect(
      t.mutation(api.mutations.react, {
        authorRef: "a",
        resourceRef: "p".repeat(513),
        kind: "like",
      }),
    ).rejects.toMatchObject(LONG_REF);
    await expect(
      t.mutation(api.mutations.react, {
        authorRef: "a",
        resourceRef: "p",
        kind: "k".repeat(129),
      }),
    ).rejects.toMatchObject(LONG_KIND);
    expect(
      await t.mutation(api.mutations.react, {
        authorRef: "a".repeat(512),
        resourceRef: "p".repeat(512),
        kind: "k".repeat(128),
      }),
    ).toEqual({ reacted: true, action: "added" });
    expect(
      await t.run((ctx) => ctx.db.query("reactions").collect()),
    ).toHaveLength(1);
  });

  test("caps count UTF-16 code units, so a 2-unit emoji counts twice", async () => {
    const t = convexTest(schema, modules);
    const ref = EMOJI.repeat(256);
    const kind = EMOJI.repeat(64);
    expect(ref.length).toBe(512);
    expect(kind.length).toBe(128);
    expect(
      await t.mutation(api.mutations.react, {
        authorRef: ref,
        resourceRef: ref,
        kind,
      }),
    ).toEqual({ reacted: true, action: "added" });
    await expect(
      t.mutation(api.mutations.react, {
        authorRef: `${ref}a`,
        resourceRef: "p",
        kind: "like",
      }),
    ).rejects.toMatchObject(LONG_REF);
    await expect(
      t.mutation(api.mutations.react, {
        authorRef: "a",
        resourceRef: "p",
        kind: `${kind}a`,
      }),
    ).rejects.toMatchObject(LONG_KIND);
  });

  test("over-limit edges stored before the cap stay readable and removable", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert("reactions", edge(BIG_AUTHOR, BIG_REF, BIG_KIND));
      await ctx.db.insert("reactions", edge("u2", BIG_REF, BIG_KIND));
      await ctx.db.insert("reactions", edge("u3", BIG_REF, "like"));
      await ctx.db.insert("reactionCounts", {
        resourceRef: BIG_REF,
        kind: BIG_KIND,
        count: 2,
      });
      await ctx.db.insert("reactionCounts", {
        resourceRef: BIG_REF,
        kind: "like",
        count: 1,
      });
    });
    const key = { authorRef: BIG_AUTHOR, resourceRef: BIG_REF, kind: BIG_KIND };

    expect(await t.query(api.queries.counts, { resourceRef: BIG_REF })).toEqual(
      [
        { kind: BIG_KIND, count: 2 },
        { kind: "like", count: 1 },
      ],
    );
    expect(await t.query(api.queries.hasReacted, key)).toBe(true);
    expect(
      await t.query(api.queries.myReactions, {
        authorRef: BIG_AUTHOR,
        resourceRef: BIG_REF,
      }),
    ).toEqual([BIG_KIND]);
    const page = await t.query(api.queries.reactors, {
      resourceRef: BIG_REF,
      kind: BIG_KIND,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(page.page.map((row) => row.authorRef)).toEqual([BIG_AUTHOR, "u2"]);

    expect(await t.mutation(api.mutations.react, key)).toEqual({
      reacted: false,
      action: "removed",
    });
    expect(
      await t.mutation(api.mutations.unreact, { ...key, authorRef: "u2" }),
    ).toBe(true);
    expect(await t.mutation(api.mutations.unreact, key)).toBe(false);
    expect(await t.query(api.queries.counts, { resourceRef: BIG_REF })).toEqual(
      [{ kind: "like", count: 1 }],
    );

    await expect(t.mutation(api.mutations.react, key)).rejects.toMatchObject(
      LONG_REF,
    );
    await expect(
      t.mutation(api.mutations.react, {
        authorRef: "u4",
        resourceRef: "post1",
        kind: BIG_KIND,
      }),
    ).rejects.toMatchObject(LONG_KIND);
    expect(await t.query(api.queries.hasReacted, key)).toBe(false);
    expect(await t.query(api.queries.counts, { resourceRef: BIG_REF })).toEqual(
      [{ kind: "like", count: 1 }],
    );
  });

  test("an over-limit legacy edge without tally rows is counted and removable", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert("reactions", edge("u1", BIG_REF, BIG_KIND));
    });
    expect(await t.query(api.queries.counts, { resourceRef: BIG_REF })).toEqual(
      [{ kind: BIG_KIND, count: 1 }],
    );
    expect(
      await t.mutation(api.mutations.unreact, {
        authorRef: "u1",
        resourceRef: BIG_REF,
        kind: BIG_KIND,
      }),
    ).toBe(true);
    expect(await t.query(api.queries.counts, { resourceRef: BIG_REF })).toEqual(
      [],
    );
  });
});
