import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const apk = process.argv[2] || 'android/app/build/outputs/apk/release/app-release.apk';
const sdk = process.env.ANDROID_HOME || 'D:/Android/sdk';
const jdk = process.env.JAVA_HOME || 'D:/Android/jdk';
const info = JSON.parse(execFileSync('python', ['-c', 'import json,zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps({"build":json.loads(z.read("assets/public/build-info.json")),"config":json.loads(z.read("assets/capacitor.config.json"))}))', apk], { encoding: 'utf8', windowsHide: true }));
const manifest = execFileSync(`${sdk}/build-tools/35.0.0/aapt.exe`, ['dump', 'badging', apk], { encoding: 'utf8', windowsHide: true });
const resources = execFileSync(`${sdk}/build-tools/35.0.0/aapt.exe`, ['dump', '--values', 'resources', apk], { encoding: 'utf8', windowsHide: true });
const mappedPaths = resources.match(/resource 0x[0-9a-f]+ [^\r\n]*:xml\/file_paths:[^\n]*\n\s+\(string(?:8|16)\) "([^"]+)"/);
assert(mappedPaths, 'FileProvider resource must exist');
const filePaths = execFileSync(`${sdk}/build-tools/35.0.0/aapt.exe`, ['dump', 'xmltree', apk, mappedPaths[1]], { encoding: 'utf8', windowsHide: true });
assert(filePaths.includes('camera_images') && filePaths.includes('notebook_backups'), 'Keep scoped camera and backup sharing paths');
assert(!filePaths.includes('E: external-path'), 'Do not expose broad external storage');
const signing = execFileSync(`${jdk}/bin/java.exe`, ['-jar', `${sdk}/build-tools/35.0.0/lib/apksigner.jar`, 'verify', '--print-certs', apk], { encoding: 'utf8', windowsHide: true });
assert(!manifest.includes('application-debuggable'), 'Release must reject debugging');
assert(!manifest.includes('android.permission.SCHEDULE_EXACT_ALARM'), 'Daily reminders must not request special exact-alarm access');
assert(!signing.includes('Android Debug'), 'Release must have its own signing identity');
assert.match(manifest, /name='io.github.zarifahmed14.alusathi'/);
assert.equal(info.config.android.webContentsDebuggingEnabled, false);
assert.equal(info.config.loggingBehavior, 'none');
assert(!info.config.server?.url && !info.config.server?.allowNavigation?.length);
assert.equal(info.build.accountsEnabled, true);
assert.equal(info.build.source, JSON.parse(fs.readFileSync('dist-mobile/build-info.json')).source);
const summary = { apk, sha256: createHash('sha256').update(fs.readFileSync(apk)).digest('hex'), source: info.build.source, releaseSignature: true, debuggable: false };
if (process.env.LIVE_URL) {
  const response = await fetch(`${process.env.LIVE_URL}/build-info.json?check=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  assert(response.ok, 'Live build metadata unavailable');
  const live = await response.json(); assert.equal(live.source, info.build.source, 'Website and Android source differ'); assert.equal(live.accountsEnabled, true);
  summary.liveWebsiteMatches = true;
}
fs.mkdirSync('test-results', { recursive: true });
fs.writeFileSync('test-results/android-release-verification.json', JSON.stringify(summary, null, 2));
console.log(summary);
