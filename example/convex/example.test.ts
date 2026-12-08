import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { register } from "../../src/test.js";

import { api } from "./_generated/api.js";
import schema from "./schema.js";

const modules = import.meta.glob("./**/*.ts");

function setup() {
  const t = convexTest(schema, modules);
  register(t); // default "reactions" mount
  register(t, "votes"); // second named mount — proves mount-safety
  return t;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("reactions — react (toggle)", () => {
  test("react adds an edge, re-react removes it (toggle)", async () => {
    const t = setup();
    const added = await t.mutation(api.mutations.react, {
      authorRef: "u1",
      kind: "like",
      resourceRef: "post1",
    });
    expect(added).toEqual({ action: "added", reacted: true });
    expect(
      await t.query(api.queries.hasReacted, {
        authorRef: "u1",
        kind: "like",
        resourceRef: "post1",
      }),
    ).toBe(true);

    const removed = await t.mutation(api.mutations.react, {
      authorRef: "u1",
      kind: "like",
      resourceRef: "post1",
    });
    expect(removed).toEqual({ action: "removed", reacted: false });
    expect(
      await t.query(api.queries.hasReacted, {
        authorRef: "u1",
        kind: "like",
        resourceRef: "post1",
      }),
    ).toBe(false);
  });

  test("createdAt is stamped from the server clock, not the caller", async () => {
    const t = setup();
    vi.setSystemTime(5000);
    await t.mutation(api.mutations.react, {
      authorRef: "u1",
      kind: "up",
      resourceRef: "post1",
    });
    const page = await t.query(api.queries.reactors, {
      kind: "up",
      paginationOpts: { cursor: null, numItems: 10 },
      resourceRef: "post1",
    });
    expect(page.page.map((row) => row.createdAt)).toEqual([5000]);
  });

  test("one subject can hold different kinds on the same resource", async () => {
    const t = setup();
    await t.mutation(api.mutations.react, {
      authorRef: "u1",
      kind: "up",
      resourceRef: "post1",
    });
    await t.mutation(api.mutations.react, {
      authorRef: "u1",
      kind: "love",
      resourceRef: "post1",
    });
    const mine = await t.query(api.queries.myReactions, {
      authorRef: "u1",
      resourceRef: "post1",
    });
    expect([...mine].sort()).toEqual(["love", "up"]);
  });
});

describe("reactions — unreact (idempotent remove)", () => {
  test("unreact removes an existing edge and returns true", async () => {
    const t = setup();
    await t.mutation(api.mutations.react, {
      authorRef: "u1",
      kind: "like",
      resourceRef: "post1",
    });
    expect(
      await t.mutation(api.mutations.unreact, {
        authorRef: "u1",
        kind: "like",
        resourceRef: "post1",
      }),
    ).toBe(true);
    expect(
      await t.query(api.queries.hasReacted, {
        authorRef: "u1",
        kind: "like",
        resourceRef: "post1",
      }),
    ).toBe(false);
  });

  test("unreact on a nonexistent edge is a no-op returning false", async () => {
    const t = setup();
    expect(
      await t.mutation(api.mutations.unreact, {
        authorRef: "ghost",
        kind: "like",
        resourceRef: "post1",
      }),
    ).toBe(false);
  });
});

describe("reactions — uniqueness under concurrency", () => {
  test("two concurrent toggles of the same edge yield exactly one edge state", async () => {
    const t = setup();
    const results = await Promise.allSettled([
      t.mutation(api.mutations.react, {
        authorRef: "u1",
        kind: "like",
        resourceRef: "post1",
      }),
      t.mutation(api.mutations.react, {
        authorRef: "u1",
        kind: "like",
        resourceRef: "post1",
      }),
    ]);
    // Both calls run in serializable transactions; the net result is a single
    // consistent edge state (present or absent), never a duplicate row.
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    expect(fulfilled.length).toBeGreaterThanOrEqual(1);
    const counts = await t.query(api.queries.counts, { resourceRef: "post1" });
    const likeCount = counts.find((c) => c.kind === "like")?.count ?? 0;
    expect(likeCount).toBeLessThanOrEqual(1);
  });
});

describe("reactions — counts", () => {
  test("tallies distinct subjects per kind, sorted by kind", async () => {
    const t = setup();
    await t.mutation(api.mutations.react, {
      authorRef: "u1",
      kind: "up",
      resourceRef: "post1",
    });
    await t.mutation(api.mutations.react, {
      authorRef: "u2",
      kind: "up",
      resourceRef: "post1",
    });
    await t.mutation(api.mutations.react, {
      authorRef: "u1",
      kind: "love",
      resourceRef: "post1",
    });
    // a reaction on a different resource must not bleed in
    await t.mutation(api.mutations.react, {
      authorRef: "u3",
      kind: "up",
      resourceRef: "other",
    });
    const counts = await t.query(api.queries.counts, { resourceRef: "post1" });
    expect(counts).toEqual([
      { count: 1, kind: "love" },
      { count: 2, kind: "up" },
    ]);
  });

  test("counts on a resource with no reactions is empty", async () => {
    const t = setup();
    expect(await t.query(api.queries.counts, { resourceRef: "empty" })).toEqual(
      [],
    );
  });
});

describe("reactions — reactors (paginated)", () => {
  test("pages reactors of one kind oldest first", async () => {
    const t = setup();
    for (const index of Array.from({ length: 3 }).keys()) {
      vi.setSystemTime(index);
      await t.mutation(api.mutations.react, {
        authorRef: `u${index}`,
        kind: "up",
        resourceRef: "post1",
      });
    }
    const first = await t.query(api.queries.reactors, {
      kind: "up",
      paginationOpts: { cursor: null, numItems: 2 },
      resourceRef: "post1",
    });
    expect(first.page.map((r) => r.authorRef)).toEqual(["u0", "u1"]);
    expect(first.isDone).toBe(false);
    const second = await t.query(api.queries.reactors, {
      kind: "up",
      paginationOpts: { cursor: first.continueCursor, numItems: 2 },
      resourceRef: "post1",
    });
    expect(second.page.map((r) => r.authorRef)).toEqual(["u2"]);
    expect(second.isDone).toBe(true);
  });

  test("reactors of a kind with none returns an empty done page", async () => {
    const t = setup();
    const r = await t.query(api.queries.reactors, {
      kind: "down",
      paginationOpts: { cursor: null, numItems: 10 },
      resourceRef: "post1",
    });
    expect(r.page).toEqual([]);
    expect(r.isDone).toBe(true);
  });

  test.each([0, 1001, 1.5, Number.POSITIVE_INFINITY])(
    "rejects an invalid bounded page size (%s) with the documented message",
    async (numItems) => {
      const t = setup();
      await expect(
        t.query(api.queries.reactors, {
          kind: "up",
          paginationOpts: { cursor: null, numItems },
          resourceRef: "post1",
        }),
      ).rejects.toMatchObject({
        data: {
          code: "INVALID_PAGE_SIZE",
          message:
            "paginationOpts.numItems must be an integer between 1 and 1000",
        },
      });
    },
  );

  test.each([0, 1.5, Number.POSITIVE_INFINITY])(
    "rejects an invalid maximumRowsRead (%s) with the documented message",
    async (maximumRowsRead) => {
      const t = setup();
      await expect(
        t.query(api.queries.reactors, {
          kind: "up",
          paginationOpts: {
            cursor: null,
            maximumRowsRead,
            numItems: 1,
          },
          resourceRef: "post1",
        }),
      ).rejects.toMatchObject({
        data: {
          code: "INVALID_PAGE_SIZE",
          message:
            "paginationOpts.maximumRowsRead must be a positive finite integer",
        },
      });
    },
  );

  test("accepts the maximum page size", async () => {
    const t = setup();
    const result = await t.query(api.queries.reactors, {
      kind: "up",
      paginationOpts: { cursor: null, numItems: 1000 },
      resourceRef: "post1",
    });
    expect(result.page).toEqual([]);
  });

  /**
   * Seeding 1001 edges takes about 1001 mutations, and convex-test scans the
   * table on each indexed read, so this test runs about 2 s on an idle machine
   * and has exceeded the 5 s default on a loaded host. The explicit timeout keeps
   * the full 1001-row range (the point of the test) without flaking.
   */
  test("returns a whole reactive cursor range: endCursor ignores maximumRowsRead", async () => {
    const t = setup();
    for (const index of Array.from({ length: 1001 }).keys()) {
      await t.mutation(api.mutations.react, {
        authorRef: `bounded-${index}`,
        kind: "up",
        resourceRef: "bounded-post",
      });
    }
    const first = await t.query(api.queries.reactors, {
      kind: "up",
      paginationOpts: { cursor: null, numItems: 1000 },
      resourceRef: "bounded-post",
    });
    const tail = await t.query(api.queries.reactors, {
      kind: "up",
      paginationOpts: { cursor: first.continueCursor, numItems: 1 },
      resourceRef: "bounded-post",
    });
    const range = await t.query(api.queries.reactors, {
      kind: "up",
      paginationOpts: {
        cursor: null,
        endCursor: tail.continueCursor,
        maximumRowsRead: 5000,
        numItems: 1,
      },
      resourceRef: "bounded-post",
    });
    expect(first.page).toHaveLength(1000);
    expect(range.page).toHaveLength(1001);
    expect(range.page.at(-1)?.authorRef).toBe("bounded-1000");
  }, 30_000);
});

describe("reactions — myReactions", () => {
  test("returns every kind a subject placed on a resource, sorted by kind", async () => {
    const t = setup();
    await t.mutation(api.mutations.react, {
      authorRef: "u1",
      kind: "up",
      resourceRef: "post1",
    });
    await t.mutation(api.mutations.react, {
      authorRef: "u1",
      kind: "love",
      resourceRef: "post1",
    });
    const mine = await t.query(api.queries.myReactions, {
      authorRef: "u1",
      resourceRef: "post1",
    });
    // Added "up" first: the result is sorted by kind, not by insertion.
    expect(mine).toEqual(["love", "up"]);
  });

  test("uses the same kind order as counts, also for mixed case", async () => {
    const t = setup();
    for (const kind of ["b", "B", "a"]) {
      await t.mutation(api.mutations.react, {
        authorRef: "u1",
        kind,
        resourceRef: "post1",
      });
    }
    const mine = await t.query(api.queries.myReactions, {
      authorRef: "u1",
      resourceRef: "post1",
    });
    const counted = await t.query(api.queries.counts, {
      resourceRef: "post1",
    });
    expect(mine).toEqual(counted.map((row) => row.kind));
  });

  test("returns empty when the subject has not reacted", async () => {
    const t = setup();
    expect(
      await t.query(api.queries.myReactions, {
        authorRef: "u1",
        resourceRef: "post1",
      }),
    ).toEqual([]);
  });
});

describe("reactions — allowlist (strict client)", () => {
  test("an allowed kind round-trips through the strict client", async () => {
    const t = setup();
    const r = await t.mutation(api.mutations.reactStrict, {
      authorRef: "u1",
      kind: "up",
      resourceRef: "post1",
    });
    expect(r).toEqual({ action: "added", reacted: true });
  });

  test("react with a kind outside the allowlist is rejected before storage", async () => {
    const t = setup();
    await expect(
      t.mutation(api.mutations.reactStrict, {
        authorRef: "u1",
        kind: "love",
        resourceRef: "post1",
      }),
    ).rejects.toThrow(
      'invalid reaction kind "love": not in the configured allowlist',
    );
    expect(await t.query(api.queries.counts, { resourceRef: "post1" })).toEqual(
      [],
    );
  });

  test("unreact removes an edge whose kind is no longer in the allowlist", async () => {
    const t = setup();
    // "love" was stored before the host dropped it from allowedKinds.
    await t.mutation(api.mutations.react, {
      authorRef: "u1",
      kind: "love",
      resourceRef: "post1",
    });
    expect(
      await t.mutation(api.mutations.unreactStrict, {
        authorRef: "u1",
        kind: "love",
        resourceRef: "post1",
      }),
    ).toBe(true);
    expect(await t.query(api.queries.counts, { resourceRef: "post1" })).toEqual(
      [],
    );
    // With no edge left, removing it again is a no-op, not an error.
    expect(
      await t.mutation(api.mutations.unreactStrict, {
        authorRef: "u1",
        kind: "love",
        resourceRef: "post1",
      }),
    ).toBe(false);
  });

  test("allowedKinds: [] rejects every react before storage", async () => {
    const t = setup();
    await expect(
      t.mutation(api.mutations.reactClosed, {
        authorRef: "u1",
        kind: "up",
        resourceRef: "post1",
      }),
    ).rejects.toThrow(
      'invalid reaction kind "up": not in the configured allowlist',
    );
    expect(await t.query(api.queries.counts, { resourceRef: "post1" })).toEqual(
      [],
    );
  });
});

describe("reactions — mount-safety (independent named mount)", () => {
  test("the same edge in two mounts is independent", async () => {
    const t = setup();
    await t.mutation(api.mutations.react, {
      authorRef: "u1",
      kind: "like",
      resourceRef: "post1",
    });
    await t.mutation(api.mutations.voteUp, {
      authorRef: "u1",
      resourceRef: "post1",
    });
    // default mount holds the "like"; the votes mount holds the "up"
    expect(await t.query(api.queries.counts, { resourceRef: "post1" })).toEqual(
      [{ count: 1, kind: "like" }],
    );
    expect(
      await t.query(api.queries.voteCounts, { resourceRef: "post1" }),
    ).toEqual([{ count: 1, kind: "up" }]);
  });
});

describe("reactions — host/component table isolation", () => {
  test("a host bookmark lives in the host table, separate from the component", async () => {
    const t = setup();
    await t.mutation(api.mutations.react, {
      authorRef: "u1",
      kind: "like",
      resourceRef: "post1",
    });
    await t.mutation(api.mutations.addBookmark, {
      label: "read later",
      resourceRef: "post1",
    });
    // the host bookmark is readable from the host table
    expect(
      await t.query(api.queries.getBookmark, { resourceRef: "post1" }),
    ).toBe("read later");
    // the component reaction is unaffected
    expect(await t.query(api.queries.counts, { resourceRef: "post1" })).toEqual(
      [{ count: 1, kind: "like" }],
    );
    // a bookmark for a resource with no reactions is fine — fully decoupled
    await t.mutation(api.mutations.addBookmark, {
      label: "x",
      resourceRef: "orphan",
    });
    expect(
      await t.query(api.queries.getBookmark, { resourceRef: "orphan" }),
    ).toBe("x");
    expect(
      await t.query(api.queries.counts, { resourceRef: "orphan" }),
    ).toEqual([]);
  });
});

describe("reactions — counts stay consistent with rows", () => {
  type T = ReturnType<typeof setup>;

  /** Total rows listed by `reactors` for one kind. */
  async function reactorCount(t: T, resourceRef: string, kind: string) {
    const page = await t.query(api.queries.reactors, {
      kind,
      paginationOpts: { cursor: null, numItems: 1000 },
      resourceRef,
    });
    return page.page.length;
  }

  async function countOf(t: T, resourceRef: string, kind: string) {
    const counts = await t.query(api.queries.counts, { resourceRef });
    return counts.find((c) => c.kind === kind)?.count ?? 0;
  }

  test("double react (sequential) toggles back to zero, not two", async () => {
    const t = setup();
    const args = { authorRef: "u1", kind: "like", resourceRef: "post1" };
    const added = await t.mutation(api.mutations.react, args);
    expect(added.action).toBe("added");
    expect(await countOf(t, "post1", "like")).toBe(1);
    const removed = await t.mutation(api.mutations.react, args);
    expect(removed.action).toBe("removed");
    expect(await countOf(t, "post1", "like")).toBe(0);
    expect(await reactorCount(t, "post1", "like")).toBe(0);
    expect(await t.query(api.queries.counts, { resourceRef: "post1" })).toEqual(
      [],
    );
  });

  test("concurrent double react leaves count, rows and hasReacted in agreement", async () => {
    const t = setup();
    const args = { authorRef: "u1", kind: "like", resourceRef: "post1" };
    await Promise.all([
      t.mutation(api.mutations.react, args),
      t.mutation(api.mutations.react, args),
    ]);
    const rows = await reactorCount(t, "post1", "like");
    expect(rows).toBeLessThanOrEqual(1);
    expect(await countOf(t, "post1", "like")).toBe(rows);
    expect(await t.query(api.queries.hasReacted, args)).toBe(rows === 1);
  });

  test("concurrent reactions from distinct subjects are all counted", async () => {
    const t = setup();
    const authors = ["a", "b", "c", "d", "e"];
    await Promise.all(
      authors.map((authorRef) =>
        t.mutation(api.mutations.react, {
          authorRef,
          kind: "up",
          resourceRef: "post1",
        }),
      ),
    );
    expect(await countOf(t, "post1", "up")).toBe(authors.length);
    expect(await reactorCount(t, "post1", "up")).toBe(authors.length);
  });

  test("concurrent react and unreact of one edge never leave count and rows apart", async () => {
    const t = setup();
    const args = { authorRef: "u1", kind: "like", resourceRef: "post1" };
    await t.mutation(api.mutations.react, args);
    await Promise.all([
      t.mutation(api.mutations.unreact, args),
      t.mutation(api.mutations.react, args),
      t.mutation(api.mutations.unreact, args),
    ]);
    const rows = await reactorCount(t, "post1", "like");
    expect(rows).toBeLessThanOrEqual(1);
    expect(await countOf(t, "post1", "like")).toBe(rows);
    expect(await t.query(api.queries.hasReacted, args)).toBe(rows === 1);
    expect(
      await t.query(api.queries.myReactions, {
        authorRef: "u1",
        resourceRef: "post1",
      }),
    ).toHaveLength(rows);
  });

  test("unreact of a missing edge leaves other subjects' counts untouched", async () => {
    const t = setup();
    await t.mutation(api.mutations.react, {
      authorRef: "u1",
      kind: "like",
      resourceRef: "post1",
    });
    // Same resource+kind, different subject; same subject, other kind/resource.
    for (const args of [
      { authorRef: "u2", kind: "like", resourceRef: "post1" },
      { authorRef: "u1", kind: "love", resourceRef: "post1" },
      { authorRef: "u1", kind: "like", resourceRef: "post2" },
    ]) {
      expect(await t.mutation(api.mutations.unreact, args)).toBe(false);
    }
    expect(await countOf(t, "post1", "like")).toBe(1);
    expect(await reactorCount(t, "post1", "like")).toBe(1);
  });

  test("unreact twice removes once and keeps the other subject's count", async () => {
    const t = setup();
    const args = { authorRef: "u1", kind: "like", resourceRef: "post1" };
    await t.mutation(api.mutations.react, args);
    await t.mutation(api.mutations.react, {
      authorRef: "u2",
      kind: "like",
      resourceRef: "post1",
    });
    expect(await t.mutation(api.mutations.unreact, args)).toBe(true);
    expect(await t.mutation(api.mutations.unreact, args)).toBe(false);
    expect(await countOf(t, "post1", "like")).toBe(1);
    expect(await reactorCount(t, "post1", "like")).toBe(1);
  });
});

describe("reactions — rejects empty refs and kind", () => {
  const valid = { authorRef: "u1", kind: "like", resourceRef: "post1" };
  const refMessage = "authorRef and resourceRef must be non-empty";
  const invalid = [
    ["authorRef", "INVALID_REF", refMessage],
    ["resourceRef", "INVALID_REF", refMessage],
    ["kind", "INVALID_KIND", "kind must be non-empty"],
  ] as const;

  test.each(invalid)(
    "react rejects an empty %s",
    async (field, code, message) => {
      const t = setup();
      await expect(
        t.mutation(api.mutations.react, { ...valid, [field]: "" }),
      ).rejects.toMatchObject({ data: { code, message } });
      expect(
        await t.query(api.queries.counts, { resourceRef: "post1" }),
      ).toEqual([]);
      expect(await t.query(api.queries.counts, { resourceRef: "" })).toEqual(
        [],
      );
    },
  );

  test.each(invalid)(
    "unreact rejects an empty %s",
    async (field, code, message) => {
      const t = setup();
      await expect(
        t.mutation(api.mutations.unreact, { ...valid, [field]: "" }),
      ).rejects.toMatchObject({ data: { code, message } });
    },
  );

  test("queries accept empty strings and return empty results", async () => {
    const t = setup();
    const empty = { authorRef: "", kind: "", resourceRef: "" };
    expect(await t.query(api.queries.counts, { resourceRef: "" })).toEqual([]);
    expect(await t.query(api.queries.hasReacted, empty)).toBe(false);
    expect(
      await t.query(api.queries.myReactions, {
        authorRef: "",
        resourceRef: "",
      }),
    ).toEqual([]);
    const page = await t.query(api.queries.reactors, {
      kind: "",
      paginationOpts: { cursor: null, numItems: 10 },
      resourceRef: "",
    });
    expect(page).toMatchObject({ isDone: true, page: [] });
  });
});
