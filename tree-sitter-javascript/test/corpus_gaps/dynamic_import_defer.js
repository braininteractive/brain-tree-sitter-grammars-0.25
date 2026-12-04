// TC39 stage 3 "deferred module evaluation", dynamic form (not part of ES2025).
// The static form `import defer * as ns from "x"` IS supported by this fork.
const ns = await import.defer("./heavy.js");
