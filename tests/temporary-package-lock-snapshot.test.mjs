import test from "node:test";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

test("temporary lockfile snapshot for dependency reproducibility", () => {
  const compressed = gzipSync(readFileSync("package-lock.json"), { level: 9 }).toString("base64");
  console.log("PACKAGE_LOCK_GZIP_BASE64_BEGIN" + compressed + "PACKAGE_LOCK_GZIP_BASE64_END");
});
