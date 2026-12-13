// Lets `node --test` load app modules as written for Next.js: extensionless relative imports and "@/" paths.
import { register } from "node:module";
register("./resolve-hooks.mjs", import.meta.url);
