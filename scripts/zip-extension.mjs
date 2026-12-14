// Builds public/pitchgix-extension.zip (folder "pitchgix-extension") from ./extension. Run after changing the extension.
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const out = resolve("public/pitchgix-extension.zip");
const tmp = mkdtempSync(join(tmpdir(), "pgx-ext-"));
try {
  cpSync("extension", join(tmp, "pitchgix-extension"), { recursive: true });
  rmSync(out, { force: true });
  // bsdtar (tar.exe on Windows 10+, tar on macOS) writes zip files with -a
  const tar = process.platform === "win32" ? `${process.env.SystemRoot}\\System32\\tar.exe` : process.platform === "darwin" ? "tar" : "bsdtar";
  execFileSync(tar, ["-a", "-cf", out, "-C", tmp, "pitchgix-extension"], { stdio: "inherit" });
  console.log("wrote", out);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
