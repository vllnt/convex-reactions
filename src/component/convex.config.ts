import { defineComponent } from "convex/server";

/**
 * The reactions component definition. Mount it in the host's
 * `convex/convex.config.ts` with `app.use(reactions)`, or
 * `app.use(reactions, { name })` for another isolated instance.
 */
const component = defineComponent("reactions");

// Nest official child components here with `component.use(child)`.

export default component;
