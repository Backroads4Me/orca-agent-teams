// The build stops on a clone that has not run `npm run setup`.

import assert from "node:assert/strict";
import { test } from "node:test";

import { tempTree } from "../dev/fixtures.ts";
import { ORCA_TYPES_TSCONFIG, requireOrcaTypes } from "../dev/orca-types.ts";

test("requireOrcaTypes throws and names npm run setup when the Orca types are missing", () => {
  const tree = tempTree();
  try {
    assert.throws(() => requireOrcaTypes(tree.dir), /npm run setup/);
  } finally {
    tree.remove();
  }
});

test("requireOrcaTypes passes once the Orca types exist", () => {
  const tree = tempTree();
  try {
    tree.write(ORCA_TYPES_TSCONFIG, "{}\n");
    assert.doesNotThrow(() => requireOrcaTypes(tree.dir));
  } finally {
    tree.remove();
  }
});
