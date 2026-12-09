import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import type { RecordDriver, SavedRecord } from "./store";
import { validRecord } from "./store";

const workspaceName = (name: string) => {
  if (name !== "guest" && !/^[a-f0-9-]{36}$/i.test(name)) throw new Error("invalid_workspace");
  return name;
};
type Batch = { name: string; committed: number; records: SavedRecord[] };

export class NativeRecordDriver implements RecordDriver {
  async remove(workspace: string) {
    const cached = await Filesystem.readdir({ path: "", directory: Directory.Cache });
    for (const file of cached.files) {
      if (file.name === "backups" && file.type === "directory") await Filesystem.rmdir({ path: "backups", directory: Directory.Cache, recursive: true });
      else if (/^AluSathi-\d{4}-\d{2}-\d{2}\.json$/.test(file.name)) await Filesystem.deleteFile({ path: file.name, directory: Directory.Cache });
    }
    await Filesystem.rmdir({ path: this.directory(workspace), directory: Directory.Data, recursive: true });
    this.batches.delete(workspace);
  }
  private batches = new Map<string, Batch[]>();
  private sequence = 0;
  private writing: Promise<void> = Promise.resolve();
  private directory(workspace: string) { return `alusathi-records/${workspaceName(workspace)}`; }
  async load(workspace: string) {
    const directory = this.directory(workspace);
    await Filesystem.mkdir({ path: directory, directory: Directory.Data, recursive: true }).catch(async error => {
      await Filesystem.stat({ path: directory, directory: Directory.Data }).catch(() => { throw error; });
    });
    const { files } = await Filesystem.readdir({ path: directory, directory: Directory.Data });
    const batches: Batch[] = [];
    for (const file of files) {
      if (!/^batch-[0-9]+-[a-f0-9-]+\.json$/.test(file.name)) continue;
      try {
        const content = await Filesystem.readFile({ path: `${directory}/${file.name}`, directory: Directory.Data, encoding: Encoding.UTF8 });
        const batch = JSON.parse(String(content.data));
        if (!Number.isSafeInteger(batch.committed) || !Array.isArray(batch.records) || batch.records.length > 128 || !batch.records.every(validRecord)) continue;
        batches.push({ ...batch, name: file.name }); this.sequence = Math.max(this.sequence, batch.committed);
      } catch { /* A complete previous generation remains available after an interrupted write. */ }
    }
    batches.sort((a, b) => a.committed - b.committed); this.batches.set(workspace, batches);
    return batches.flatMap(batch => batch.records);
  }
  save(workspace: string, records: SavedRecord[]) {
    const next = this.writing.then(() => this.commit(workspace, records));
    this.writing = next.catch(() => {});
    return next;
  }
  private async commit(workspace: string, records: SavedRecord[]) {
    if (!records.length) return;
    if (!records.every(validRecord)) throw new Error("invalid_records");
    const committed = this.sequence = Math.max(Date.now(), this.sequence + 1);
    const name = `batch-${committed}-${crypto.randomUUID()}.json`;
    const path = `${this.directory(workspace)}/${name}`;
    const data = JSON.stringify({ committed, records });
    await Filesystem.writeFile({ path, directory: Directory.Data, encoding: Encoding.UTF8, recursive: true, data });
    const check = await Filesystem.readFile({ path, directory: Directory.Data, encoding: Encoding.UTF8 });
    if (check.data !== data) throw new Error("save_verification_failed");
    const batches = [...(this.batches.get(workspace) || []), { name, committed, records }];
    this.batches.set(workspace, batches);
    const generations = new Map<string, { batch: Batch; row: SavedRecord }[]>();
    for (const batch of batches) for (const row of batch.records) {
      const list = [...(generations.get(row.key) || []), { batch, row }];
      list.sort((a, b) => b.row.clock - a.row.clock || b.batch.committed - a.batch.committed);
      generations.set(row.key, list);
    }
    const keep = new Set<string>();
    for (const list of generations.values()) for (const item of list.slice(0, list[0].row.value === null ? 1 : 2)) keep.add(item.batch.name);
    for (const batch of batches) if (!keep.has(batch.name)) {
      await Filesystem.deleteFile({ path: `${this.directory(workspace)}/${batch.name}`, directory: Directory.Data }).catch(() => {});
    }
    this.batches.set(workspace, batches.filter(batch => keep.has(batch.name)));
  }
}

export class BrowserRecordDriver implements RecordDriver {
  async remove(workspace: string) {
    workspaceName(workspace); const db = await this.database();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("records", "readwrite"), store = tx.objectStore("records"), request = store.openCursor();
        request.onsuccess = () => { const cursor = request.result; if (!cursor) return; if (cursor.value.workspace === workspace) cursor.delete(); cursor.continue(); };
        tx.oncomplete = () => resolve(); tx.onerror = tx.onabort = () => reject(tx.error || new Error("remove_failed"));
      });
    } finally { db.close(); }
  }
  private async database() {
    return await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("alusathi-device-records", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("records", { keyPath: "id" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async load(workspace: string) {
    workspaceName(workspace); const db = await this.database();
    try {
      return await new Promise<SavedRecord[]>((resolve, reject) => {
        const request = db.transaction("records").objectStore("records").getAll();
        request.onsuccess = () => resolve(request.result.filter(row => row.workspace === workspace).map(row => row.record));
        request.onerror = () => reject(request.error);
      });
    } finally { db.close(); }
  }
  async save(workspace: string, records: SavedRecord[]) {
    workspaceName(workspace); const db = await this.database();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("records", "readwrite");
        for (const record of records) {
          const id = `${workspace}:${record.key}`, store = tx.objectStore("records");
          const old = store.get(id);
          old.onsuccess = () => { if (!old.result || old.result.record.clock <= record.clock) store.put({ id, workspace, record }); };
        }
        tx.oncomplete = () => resolve();
        tx.onerror = tx.onabort = () => reject(tx.error || new Error("save_aborted"));
      });
    } finally { db.close(); }
  }
}

export const recordDriver = Capacitor.isNativePlatform() ? new NativeRecordDriver() : new BrowserRecordDriver();
