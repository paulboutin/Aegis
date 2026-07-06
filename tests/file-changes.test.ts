import assert from "node:assert/strict";
import test from "node:test";

import { parseUnifiedDiffFileChanges } from "../src/shared/file-changes";

test("parseUnifiedDiffFileChanges counts multi-file diffs without git headers", () => {
  const changes = parseUnifiedDiffFileChanges(
    [
      "--- a/README.md",
      "+++ b/README.md",
      "@@ -1,2 +1,3 @@",
      " one",
      "+two",
      "-three",
      "--- a/src/app.ts",
      "+++ b/src/app.ts",
      "@@ -4,2 +4,4 @@",
      "+const enabled = true;",
      "+export { enabled };",
      " keep",
      "--- a/test/app.test.ts",
      "+++ b/test/app.test.ts",
      "@@ -8,4 +8,3 @@",
      "-assert.equal(enabled, false);",
      "+assert.equal(enabled, true);"
    ].join("\n"),
    "applied"
  );

  assert.deepEqual(changes, [
    { path: "README.md", additions: 1, deletions: 1, status: "applied", operation: undefined },
    { path: "src/app.ts", additions: 2, deletions: 0, status: "applied", operation: undefined },
    { path: "test/app.test.ts", additions: 1, deletions: 1, status: "applied", operation: undefined }
  ]);
});
