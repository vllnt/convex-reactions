import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * The example host app's own table: host-side state living entirely
 * outside the component's sandboxed `reactions` table — used to prove the
 * component never reaches into host tables (and the host never into the
 * component's, except through the exported client).
 */
export default defineSchema({
  bookmarks: defineTable({
    label: v.string(),
    resourceRef: v.string(),
  }).index("by_resource", ["resourceRef"]),
});
