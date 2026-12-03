import test from "node:test";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

test("temporary lockfile snapshot", () => {
  const compressed = gzipSync(readFileSync("package-lock.json"), { level: 9 }).toString("base64");
  console.log("LOCKFILE_SNAPSHOT_BEGIN" + compressed + "LOCKFILE_SNAPSHOT_END");
});
