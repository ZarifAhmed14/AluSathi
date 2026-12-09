# Camera and recognition release — 6 December 2026

## Delivered

- Live camera preview and JPEG capture on the farmer photo screen; gallery remains available. Rear camera is preferred. Camera tracks stop on capture, close, navigation, backgrounding, and late permission resolution.
- Separate potato and potato-leaf input paths. Leaves use the expanded plant model and never receive tuber age or variety results. Leaf symptom recording is accessible from the farmer photo screen.
- Three supported tuber varieties: Asterix, Diamant, Lal Pakri. A new known-variety rejection head and confidence threshold can return an unidentified variety. Unidentified potatoes are never assigned Hagrai automatically.
- Leaf metadata and model weights cache together. After a successful online leaf check, the website can repeat it after an offline reload. Android bundles the weights and runtime and passed a leaf check without internet.
- Signed Android release 1.2.0, version code 4. Website deployed to https://alusathi-fieldwatch.vercel.app, deployment `dpl_Eya5JTCi3eRTTJ7x9F9tY9nvJ6oj`.

## Measured recognition limits

Calibration script: `ml/prepare_recognition_release.py`. Thresholds were selected on validation data, then evaluated on reserved tests.

Leaf model training used 9,656 photos; validation 2,428; test 3,134, plus 72 external BARI photos. The selected potato confidence threshold is 0.9639210700988771. Intermediate scores produce an uncertain result.

| Reserved source | Confident potato results | Other plants incorrectly accepted |
| --- | ---: | ---: |
| PlantDoc | 5/16 | 8/220 |
| PlantVillage | 378/408 | 0/1,892 |
| Indonesia field | 566/598 | No negative photos in this group |
| BARI external | 49/72 | No negative photos in this group |

On mixed PlantDoc scenes, false acceptance fell from 28/220 at a 0.5 threshold to 8/220. This deliberately trades confident potato recognition for fewer wrong acceptances: at 0.5, BARI acceptance was 69/72 and PlantDoc acceptance was 9/16. These figures do not establish general field accuracy.

The variety rejection model accepted 291/311 Asterix, 222/248 Diamant, and 234/242 Lal Pakri test photos. It rejected 1,957/2,356 Rumana photos (83.1%); 399 were still accepted as a known variety. Rejection is trained against Rumana and is not validated for every unfamiliar variety. Acceptance counts alone do not establish correct variety classification.

**Hagrai recognition is pending labeled Hagrai data. Physical Android testing is pending; the user selected emulator testing. Neither is claimed complete.** Leaf identity recognition is not disease diagnosis.

Calibration evidence remains under `.ml-data/candidates/recognition-release-20261206/` (`leaf-calibration.json`, `variety-rejection.json`). Raw datasets remain outside version control.

## Verification

- Browser camera checks: preview, capture, cancellation, denied permission, navigation and late permission resolution; passed locally and on production.
- Real ONNX integration: leaf positive/negative fixtures, separate leaf/tuber paths, supported varieties, unknown handling, narrow-screen layout; passed locally and on production.
- Website offline regression: initially reproduced missing versioned JSON metadata after offline reload. Extended the existing same-origin model cache to JSON. Online → offline reload → reconnect now passes locally and on production (`tests/leaf-offline-recovery.cjs`). Website models must first be downloaded online.
- Signed APK on dedicated Android API 35 emulator: native camera permission, camera preview, JPEG capture and bundled leaf inference with Wi-Fi/mobile data disabled passed (`tests/android-camera-recognition.cjs`). This checks emulator hardware, not a physical camera or optical conditions.
- Android notebook recovery: six farmer routes, buyer navigation, real expense entry offline, force-stop/restart and restoration after removing the browser mirror passed (`tests/android-device.cjs`). No app data was cleared. This is guest recovery, not proof of cross-device account sync.
- Existing weak-network, recognition-network and mobile-build checks passed. TypeScript, focused ESLint, production web build and signed Android build passed.
- Production consistency: all 19 checked public assets match local SHA-256 hashes, including the new models/metadata; eight routes load without broken entry scripts. Web and APK source fingerprints match. Independently built HTML entry filenames differ, so raw index bytes are not treated as source identity.
- Focused VibeSec review: camera only, no microphone request; local model paths with validated metadata; no new upload endpoint or secret. Release signature verified, debugging disabled, cleartext disabled, backup disabled, scoped FileProvider preserved. The service-worker addition caches only same-origin model JSON, not private account responses.

## Artifacts

- APK: `D:/Android/builds/AluSathi-1.2.0-release.apk`
- APK SHA-256: `735bd442467e8550054fcb79265e06fde715b054154d906efe017a9729cdef82`
- Leaf ONNX SHA-256: `a7e71f02af65c9fc08857f9924cfb897a696b8bf355381df2338128cbd7defe4`
- Variety ONNX SHA-256: `f96a2acba6bd4ac72e49142bdef794bc453c80a1089c84b72897b48d63382049`
- Evidence: `test-results/reliability/live-consistency.json`, `test-results/android-release-verification.json`, `test-results/android-camera-recognition.png`.

Deploy source backup: `D:/Backups/AluSathi/web-release-2026-12-06T12-48-02-207Z/source`. Existing unrelated working-tree edits were preserved; no blanket GitHub commit was made.
