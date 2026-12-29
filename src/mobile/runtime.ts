import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Preferences } from "@capacitor/preferences";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { DeviceStore, parseBackup, savedKey } from "./store";
import { recordDriver } from "./drivers";
import { cloudDriver } from "./cloud";
import { nativeAuth, startAuthLinks } from "./native-auth";
import { androidDevice, reminderTime, setReminder } from "./reminders";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { clearPendingScans } from "../lib/pending-scans";

const privacy = registerPlugin<{ status(): Promise<{ enabled: boolean; available: boolean }>; setEnabled(value: { enabled: boolean }): Promise<void> }>("NotebookPrivacy");

const native = Capacitor.isNativePlatform();
export const isNativeApp = native;
startAuthLinks();
const original = { set: Storage.prototype.setItem, remove: Storage.prototype.removeItem, clear: Storage.prototype.clear };
const mirror = {
  getItem: (key: string) => localStorage.getItem(key),
  setItem: (key: string, value: string) => original.set.call(localStorage, key, value),
  removeItem: (key: string) => original.remove.call(localStorage, key),
  key: (index: number) => localStorage.key(index),
  get length() { return localStorage.length; },
};
let store: DeviceStore;
let token: string | null = null;
let tokenOwner: string | null = null;
let timer: ReturnType<typeof setTimeout>;
let syncBusy = false, switching = false, startupError = false;
let activeSync: Promise<number> | null = null;
let accountChanges: Promise<unknown> = Promise.resolve();
// The local notebook owner is not proof of an authenticated session.
export function aiHeaders(): Record<string,string> {
  return token && recordOwnerId(true) ? { Authorization: "Bearer " + token } : {};
}
export function recordOwnerId(requireSession = false) {
  if (requireSession && (!token || tokenOwner !== store?.workspace)) return undefined;
  return store?.workspace !== "guest" ? store?.workspace : undefined;
}
function connectedCloud() {
  if (!token || tokenOwner !== store.workspace) throw new Error("account_mismatch");
  const jwt = token;
  return cloudDriver(() => jwt);
}
const metaKey = "alusathi-mobile-workspace";
const bn = () => document.documentElement.lang.startsWith("bn");
const t = (bangla: string, english: string) => bn() ? bangla : english;
function notify() { window.dispatchEvent(new Event("alusathi-device-status")); }
function changed() {
  notify();
  if (store?.pending.size && !store.error) {
    clearTimeout(timer);
    timer = setTimeout(() => void flushDeviceStorage().then(() => syncRecords(false)).catch(() => notify()), 150);
  }
}
async function workspace() {
  async function readNative() {
    let timeout: ReturnType<typeof setTimeout>;
    return await Promise.race([
      Preferences.get({ key: metaKey }),
      new Promise<never>((_resolve, reject) => { timeout = setTimeout(() => reject(new Error("native_startup_timeout")), 1500); }),
    ]).finally(() => clearTimeout(timeout));
  }
  // A WebView reload can lose the first native callback. Retrying this read is safe.
  const value = native ? (await readNative().catch(readNative)).value : mirror.getItem(metaKey);
  return value && /^[a-f0-9-]{36}$/i.test(value) ? value : "guest";
}
async function saveWorkspace(value: string) {
  if (native) await Preferences.set({ key: metaKey, value }); else mirror.setItem(metaKey, value);
}
export const ready = (async () => {
  let deviceOpened = false;
  try {
    store = new DeviceStore(await workspace(), recordDriver, mirror, changed);
    await store.open();
    deviceOpened = true;
    if (nativeAuth) {
      // An expired session must not hold the offline screens behind a network retry.
      let timeout: ReturnType<typeof setTimeout>;
      const { data } = await Promise.race([
        nativeAuth.auth.getSession(),
        new Promise<{ data: { session: null } }>(resolve => { timeout = setTimeout(() => resolve({ data: { session: null } }), 2500); }),
      ]).finally(() => clearTimeout(timeout));
      if (data.session) {
        token = data.session.access_token;
        const changed = await bindAccount(data.session.user.id, token);
        if (changed) await syncRecords(true).catch(() => {});
      }
      nativeAuth.auth.onAuthStateChange((_event, session) => {
        // Do not run another auth request inside the auth callback.
        token = session?.access_token || null;
        tokenOwner = session?.user.id || null;
      });
    } else if (location.pathname.startsWith("/marketplace/") && import.meta.env.VITE_ENABLE_ACCOUNTS === "true") {
      try {
        const response = await fetch("/api/auth/session", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-AluSathi-Request": "1" }, body: "{}", signal: AbortSignal.timeout(8000) });
        if (response.ok) {
          const data = await response.json();
          const changed = await bindAccount(data.user?.id || null, data.access_token || null);
          if (changed) await syncRecords(true).catch(() => {});
        }
      } catch { /* Offline access keeps the last account's records on this device. */ }
    }
  } catch { if (!deviceOpened) startupError = true; notify(); }
})();

Storage.prototype.setItem = function(key, value) {
  if (this === localStorage && savedKey(String(key)) && switching) throw new Error("account_switch_in_progress");
  original.set.call(this, key, value);
  if (this === localStorage && savedKey(String(key)) && store) store.write(String(key), String(value));
};
Storage.prototype.removeItem = function(key) {
  if (this === localStorage && savedKey(String(key)) && switching) throw new Error("account_switch_in_progress");
  original.remove.call(this, key);
  if (this === localStorage && store) store.write(String(key), null);
};
Storage.prototype.clear = function() {
  if (this === localStorage && switching) throw new Error("account_switch_in_progress");
  const keys = this === localStorage ? Object.keys(localStorage).filter(savedKey) : [];
  original.clear.call(this);
  if (store) keys.forEach(key => store.write(key, null));
};

export async function flushDeviceStorage() {
  if (startupError) {
    if (!store) store = new DeviceStore(await workspace(), recordDriver, mirror, changed);
    await store.open(); startupError = false;
  }
  if (!store) throw new Error("device_storage_unavailable");
  await store.flush();
}
export function bindAccount(userId: string | null, accessToken: string | null) {
  const change = accountChanges.then(() => switchAccount(userId, accessToken));
  accountChanges = change.catch(() => {});
  return change;
}
async function switchAccount(userId: string | null, accessToken: string | null) {
  const next = userId || "guest";
  if (next !== "guest" && !/^[a-f0-9-]{36}$/i.test(next)) throw new Error("invalid_account");
  if (activeSync) await activeSync.catch(() => {});
  token = accessToken; tokenOwner = userId;
  if (!store || store.workspace === next) { notify(); return false; }
  switching = true;
  try {
    await store.flush();
    // Stage the next workspace before touching the currently visible records.
    const staged = new Map<string, string>();
    const temporaryMirror = { getItem: (key: string) => staged.get(key) ?? null, setItem: (key: string, value: string) => { staged.set(key, value); }, removeItem: (key: string) => { staged.delete(key); }, key: (index: number) => [...staged.keys()][index], get length() { return staged.size; } };
    const nextStore = new DeviceStore(next, recordDriver, temporaryMirror);
    await nextStore.open();
    const previous = Object.keys(localStorage).filter(savedKey).map(key => [key, mirror.getItem(key)!] as const);
    try {
      for (const [key] of previous) mirror.removeItem(key);
      for (const [key, value] of staged) mirror.setItem(key, value);
      await saveWorkspace(next);
    } catch (error) {
      for (const key of Object.keys(localStorage).filter(savedKey)) mirror.removeItem(key);
      for (const [key, value] of previous) mirror.setItem(key, value);
      throw error;
    }
    nextStore.attachMirror(mirror, changed); store = nextStore;
    return true;
  } finally { switching = false; notify(); }
}
export async function syncRecords(pull = true): Promise<number> {
  if (activeSync) { await activeSync.catch(() => {}); return syncRecords(pull); }
  if (switching || !token || tokenOwner !== store?.workspace || store?.workspace === "guest" || !navigator.onLine) return 0;
  syncBusy = true; notify();
  activeSync = store.sync(connectedCloud(), pull);
  try {
    const received = await activeSync;
    if (received) window.dispatchEvent(new Event("storage"));
    return received;
  }
  catch (error) { console.warn("alusathi.sync.failed"); throw error; }
  finally { syncBusy = false; activeSync = null; notify(); }
}

function openStorage() {
  document.querySelector<HTMLDialogElement>("#device-records")?.remove();
  const dialog = document.createElement("dialog"); dialog.id = "device-records";
  dialog.setAttribute("aria-labelledby", "device-records-title");
  dialog.innerHTML = `<form method="dialog"><button class="device-close" aria-label="${t("বন্ধ করুন", "Close")}">×</button></form><h2 id="device-records-title">${t("সেভ ও ব্যাকআপ", "Saving & backup")}</h2><p data-device-state role="status"></p><div class="device-buttons"><button data-sync>${t("অনলাইনে মিলিয়ে নিন", "Sync now")}</button><button data-export>${t("ব্যাকআপ নিন", "Export backup")}</button><label>${t("ব্যাকআপ ফিরিয়ে আনুন", "Restore backup")}<input data-import type="file" accept="application/json,.json"></label></div><p>${t("ব্যাকআপে আপনার খাতা, প্রোফাইল ও সেভ করা তথ্য থাকে। ফাইলটি নিরাপদে রাখুন।", "Backups contain your notebook, profile and saved records. Keep the file private.")}</p><a href="/account">${t("অ্যাকাউন্টে লগইন করুন", "Sign in to your account")}</a><div data-conflicts></div><p data-device-message role="status"></p>`;
  document.body.append(dialog);
  const state = dialog.querySelector<HTMLElement>("[data-device-state]")!;
  const message = dialog.querySelector<HTMLElement>("[data-device-message]")!;
  const render = () => {
    state.textContent = startupError || store?.error ? t("ফোনে সেভ হয়নি। আবার চেষ্টা করুন।", "Could not save on this device. Please retry.")
      : store?.pending.size ? t("ফোনে সেভ হচ্ছে…", "Saving on this device…")
      : syncBusy ? t("অনলাইনে মেলানো হচ্ছে…", "Syncing…")
      : !token ? t("এই ডিভাইসে সেভ আছে। অনলাইনে রাখতে লগইন করুন।", "Saved on this device. Sign in for account sync.")
      : [...store.records.values()].some(row => row.dirty) ? t("এই ডিভাইসে সেভ আছে। অনলাইনে পাঠানো বাকি।", "Saved on this device. Upload pending.")
      : t("এই ডিভাইসে সেভ আছে।", "Saved on this device.");
    const conflicts = dialog.querySelector<HTMLElement>("[data-conflicts]")!; conflicts.replaceChildren();
    for (const [key, remote] of store?.conflicts || []) {
      const row = document.createElement("section"), title = document.createElement("p");
      const name = key.startsWith("alusathi-farm-ledger-v1") ? t("খরচের খাতা", "Expense notebook")
        : key === "alusathi-field-actions-v1" ? t("জমির কাজ ও ছবির নোট", "Fieldwork and photo notes")
        : t("সেভ করা তথ্য", "Saved records");
      title.textContent = `${name}: ${t("দুই ডিভাইসে আলাদা লেখা আছে। দুটোই রাখতে আগে ব্যাকআপ নিন।", "Different changes on two devices. Export a backup first to keep both copies.")}`; row.append(title);
      for (const [label, action] of [[t("এই ফোনের লেখা রাখুন", "Keep this device's copy"), () => store.keepLocal(key, connectedCloud())], [t("অনলাইনের লেখা নিন", "Use online copy"), () => store.applyRemote(remote)]] as const) {
        const button = document.createElement("button"); button.textContent = label;
        button.onclick = () => void run(button, async () => { await action(); render(); }); row.append(button);
      }
      conflicts.append(row);
    }
  };
  async function run(button: HTMLButtonElement | HTMLInputElement, action: () => Promise<void>) {
    button.disabled = true; message.textContent = "";
    try { await action(); }
    catch (error) { message.textContent = error instanceof Error && error.message === "phone_lock_required" ? t("আগে ফোনের সেটিংসে PIN বা পাসওয়ার্ড চালু করুন।", "Set a phone screen-lock PIN or password first.") : t("কাজটি হয়নি। অনুমতি, ইন্টারনেট ও খালি জায়গা দেখে আবার চেষ্টা করুন।", "Could not finish. Check permissions, your connection and free space, then retry."); }
    finally { button.disabled = false; render(); }
  }
  const sync = dialog.querySelector<HTMLButtonElement>("[data-sync]")!;
  sync.onclick = () => void run(sync, async () => {
    await flushDeviceStorage();
    if (!token || !navigator.onLine) throw new Error("sign_in_and_connect");
    const received = await syncRecords(); render();
    if (received && !store.conflicts.size) {
      message.textContent = t("তথ্য এসেছে। পাতা আবার খুলতে নিচে চাপুন।", "Records downloaded. Reload to show them.");
      const reload = document.createElement("button"); reload.textContent = t("আবার খুলুন", "Reload"); reload.onclick = () => location.reload(); message.append(reload);
    } else if (!store.conflicts.size) message.textContent = t("অনলাইনে মেলানো হয়েছে।", "Account records synced.");
  });
  const download = dialog.querySelector<HTMLButtonElement>("[data-export]")!;
  download.onclick = () => void run(download, async () => {
    await flushDeviceStorage(); const data = store.backup(), name = `AluSathi-${new Date().toISOString().slice(0, 10)}.json`;
    parseBackup(data);
    if (native) {
      const file = await Filesystem.writeFile({ path: `backups/${name}`, directory: Directory.Cache, encoding: Encoding.UTF8, recursive: true, data });
      await Share.share({ title: "AluSathi backup", files: [file.uri] });
    } else {
      const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
      const link = document.createElement("a"); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  });
  const remove = document.createElement("button"); remove.textContent = t("এই ফোন থেকে খাতা সরান", "Remove notebook from this device");
  dialog.querySelector(".device-buttons")!.append(remove);
  remove.onclick = () => void run(remove, async () => {
    if (!confirm(t("এই ফোনের খাতা মুছে যাবে এবং লগআউট হবে। অনলাইনের তথ্য মুছবে না। সেভ না হওয়া কাজ হারাতে পারেন। আগে ব্যাকআপ নিন। এগোবেন?", "Remove this device's notebook and sign out? Online records remain. Unsynced work may be lost. Export a backup first."))) return;
    if (activeSync) await activeSync.catch(() => {});
    switching = true;
    try {
      await store.flush();
      if (nativeAuth) {
        await nativeAuth.auth.stopAutoRefresh();
        await SecureStorage.removeItem("alusathi-native-auth-v1");
        await SecureStorage.removeItem("alusathi-native-auth-v1-code-verifier");
      } else {
        const { accountRequest } = await import("../integrations/supabase/client");
        await accountRequest("signout", { access_token: token });
      }
      await clearPendingScans(store.workspace);
      await recordDriver.remove(store.workspace);
      if (androidDevice) await setReminder(null);
      for (const key of Object.keys(localStorage).filter(savedKey)) mirror.removeItem(key);
      token = null; tokenOwner = null; await saveWorkspace("guest"); location.replace("/auth");
    } finally { switching = false; }
  });
  if (androidDevice) {
    const lock = document.createElement("button"); lock.textContent = t("খাতার লক দেখুন", "Notebook lock");
    dialog.querySelector(".device-buttons")!.append(lock);
    lock.onclick = () => void run(lock, async () => {
      const status = await privacy.status();
      if (!status.available) throw new Error("phone_lock_required");
      await privacy.setEnabled({ enabled: !status.enabled });
      lock.textContent = !status.enabled ? t("খাতার লক বন্ধ করুন", "Disable notebook lock") : t("খাতার লক চালু করুন", "Enable notebook lock");
      message.textContent = !status.enabled ? t("খাতার লক চালু হয়েছে।", "Notebook lock enabled.") : t("খাতার লক বন্ধ হয়েছে।", "Notebook lock disabled.");
    });
    void privacy.status().then(status => { lock.textContent = status.enabled ? t("খাতার লক বন্ধ করুন", "Disable notebook lock") : t("খাতার লক চালু করুন", "Enable notebook lock"); }).catch(() => {});
    const label = document.createElement("label"); label.textContent = t("প্রতিদিন কাজের মনে করানো", "Daily task reminder");
    const time = document.createElement("input"); time.type = "time"; time.value = "08:00"; label.append(time);
    const save = document.createElement("button"); save.textContent = t("মনে করানো চালু করুন", "Set reminder");
    const stop = document.createElement("button"); stop.textContent = t("মনে করানো বন্ধ করুন", "Turn off reminder");
    dialog.querySelector(".device-buttons")!.append(label, save, stop);
    void reminderTime().then(value => { if (value) time.value = value; }).catch(() => {});
    save.onclick = () => void run(save, async () => { await setReminder(time.value); message.textContent = t("প্রতিদিন এই সময়ের কাছাকাছি মনে করানো হবে।", "A reminder is set for around this time each day."); });
    stop.onclick = () => void run(stop, async () => { await setReminder(null); message.textContent = t("মনে করানো বন্ধ হয়েছে।", "Reminder turned off."); });
  }
  const upload = dialog.querySelector<HTMLInputElement>("[data-import]")!;
  upload.onchange = () => void run(upload, async () => {
    const file = upload.files?.[0]; if (!file) return;
    if (file.size > 12 * 1024 * 1024) throw new Error("backup_too_large");
    const records = parseBackup(await file.text(), store.workspace);
    if (!window.confirm(t("ব্যাকআপের একই খাতার লেখা বদলে যাবে। ফিরিয়ে আনবেন?", "Matching saved records will be replaced by this backup. Restore?"))) return;
    await store.import(records); location.reload();
  });
  window.addEventListener("alusathi-device-status", render);
  dialog.addEventListener("close", () => { window.removeEventListener("alusathi-device-status", render); dialog.remove(); }, { once: true });
  render(); dialog.showModal();
}
document.addEventListener("click", event => {
  if ((event.target as Element).closest("[data-device-store]")) { event.preventDefault(); void ready.then(openStorage); }
});
function savingNotice() {
  let button = document.querySelector<HTMLButtonElement>("#device-save-notice");
  if (!button) {
    if (!document.body) return;
    button = document.createElement("button"); button.id = "device-save-notice"; button.setAttribute("data-device-store", "");
    button.setAttribute("role", "status"); document.body.append(button);
  }
  button.hidden = !startupError && !store?.error;
  button.textContent = t("ফোনে সেভ হয়নি—আবার চেষ্টা করুন", "Device save failed—tap to retry");
}
window.addEventListener("alusathi-device-status", savingNotice);
void ready.then(savingNotice);
void ready.then(() => syncRecords(true)).catch(notify);
window.addEventListener("online", () => void ready.then(() => syncRecords(true)).catch(notify));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) void flushDeviceStorage().catch(notify);
  else void ready.then(() => syncRecords(true)).catch(notify);
});
if (native) {
  void App.addListener("appStateChange", ({ isActive }) => {
    if (!isActive) void flushDeviceStorage().catch(notify);
    else void ready.then(() => syncRecords(true)).catch(notify);
  });
  void App.addListener("backButton", async ({ canGoBack }) => {
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
    if (dialog) { dialog.close(); return; }
    if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return;
    }
    const menu = document.querySelector<HTMLDetailsElement>("details[open]");
    if (menu) { menu.open = false; return; }
    const field = document.activeElement;
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) { field.blur(); return; }
    await flushDeviceStorage().catch(notify);
    if (canGoBack) history.back(); else await App.minimizeApp();
  });
}
const viewport = window.visualViewport;
let fullHeight = viewport?.height || innerHeight;
viewport?.addEventListener("resize", () => {
  const typing = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;
  if (!typing) fullHeight = viewport.height;
  document.documentElement.classList.toggle("keyboard-open", typing && fullHeight - viewport.height > 140);
});
document.addEventListener("focusout", () => document.documentElement.classList.remove("keyboard-open"));
