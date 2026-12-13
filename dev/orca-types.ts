// `tsconfig.json` extends the Orca type package that `npm run setup` writes. esbuild only warns
// when an extended config is missing, so without this check a fresh clone builds and exits 0
// on a degraded config.

import { existsSync } from "node:fs";
import { join } from "node:path";

export const ORCA_TYPES_TSCONFIG = ".orca/types/tsconfig.json";

/** Throws when the Orca type package is missing under `root`. */
export function requireOrcaTypes(root = "."): void {
  if (!existsSync(join(root, ORCA_TYPES_TSCONFIG))) {
    throw new Error(
      `build: ${ORCA_TYPES_TSCONFIG} is missing. Run \`npm run setup\` once per clone; it writes the Orca types that tsconfig.json extends.`,
    );
  }
}
