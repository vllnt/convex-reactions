import { convexTest } from "convex-test";
import { expect, test } from "vitest";

import { register } from "../../src/test.js";

import { api } from "./_generated/api.js";
import schema from "./schema.js";

const modules = import.meta.glob("./**/*.ts");

/**
 * `register` must accept a `convexTest` instance built from the HOST schema
 * (here with its own `bookmarks` table), not only the component's schema. This
 * file is type-checked by `pnpm typecheck:ci`, so a too-narrow `register`
 * signature fails CI with TS2345 before any test runs.
 */
test("register mounts on a host-schema convexTest under the default and a named mount", async () => {
  const t = convexTest(schema, modules);
  register(t);
  register(t, "votes");

  await t.run(async (ctx) => {
    await ctx.db.insert("bookmarks", { label: "host", resourceRef: "post1" });
  });
  await t.mutation(api.mutations.react, {
    authorRef: "u1",
    kind: "like",
    resourceRef: "post1",
  });
  await t.mutation(api.mutations.voteUp, {
    authorRef: "u1",
    resourceRef: "post1",
  });

  expect(await t.query(api.queries.getBookmark, { resourceRef: "post1" })).toBe(
    "host",
  );
  expect(await t.query(api.queries.counts, { resourceRef: "post1" })).toEqual([
    { count: 1, kind: "like" },
  ]);
  expect(
    await t.query(api.queries.voteCounts, { resourceRef: "post1" }),
  ).toEqual([{ count: 1, kind: "up" }]);
});
