import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const windows = process.platform === "win32";
const env = { ...process.env };
const task = process.argv.includes("--release") ? "assembleRelease" : "assembleDebug";

if (windows && existsSync("D:/Android")) {
  if (existsSync("D:/Android/jdk/bin/java.exe")) env.JAVA_HOME ??= "D:/Android/jdk";
  if (existsSync("D:/Android/sdk")) env.ANDROID_HOME ??= "D:/Android/sdk";
  env.GRADLE_USER_HOME ??= "D:/Android/gradle-cache";
  env.ANDROID_USER_HOME ??= "D:/Android/user";
}

const result = spawnSync(
  windows ? "cmd.exe" : "sh",
  windows
    ? ["/d", "/c", "gradlew.bat", task, "--no-daemon", "--max-workers=2"]
    : ["./gradlew", task, "--no-daemon", "--max-workers=2"],
  { cwd: fileURLToPath(new URL("../android/", import.meta.url)), env, stdio: "inherit" },
);

if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
