// TC39 stage 3 "source phase imports" (not part of ES2025). Fails to parse.
import source wasmModule from "./module.wasm";

const mod = await import.source("./module.wasm");
