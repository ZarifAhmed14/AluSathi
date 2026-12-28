import { validLedgerRow } from "../lib/notebook.ts";
export type SavedRecord = {
  key: string; value: string | null; revision: string; clock: number;
  serverVersion: number; dirty: boolean;
};
export type CloudRecord = { record_key: string; value: string | null; version: number };
export interface RecordDriver {
  load(workspace: string): Promise<SavedRecord[]>;
  save(workspace: string, records: SavedRecord[]): Promise<void>;
}
export interface CloudDriver {
  list(): Promise<CloudRecord[]>;
  put(key: string, value: string | null, expected: number): Promise<CloudRecord & { conflict: boolean }>;
}
export const MAX_BACKUP_BYTES = 12 * 1024 * 1024;
export function savedKey(key: string) {
  return /^alusathi-[a-zA-Z0-9_.:-]{1,150}$/.test(key)
    && !/(?:token|password|auth|session|weather|retail-potato-observations|market-demo|mobile-)/i.test(key)
    && !["alusathi-demo", "alusathi-role", "alusathi-lang", "alusathi-marketplace-language", "alusathi-home-theme"].includes(key);
}
export function validRecord(row: SavedRecord) {
  return row && savedKey(row.key) && (row.value === null || typeof row.value === "string" && row.value.length <= 6 * 1024 * 1024)
    && typeof row.revision === "string" && Number.isSafeInteger(row.clock) && row.clock >= 0
    && Number.isSafeInteger(row.serverVersion) && row.serverVersion >= 0 && typeof row.dirty === "boolean";
}
// Accidental corruption check only. A file is never proof of account ownership.
function checksum(records: unknown) {
  let hash = 2166136261;
  const text = JSON.stringify(records);
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
}

function checkFinancial(key: string, value: string, workspace?: string) {
  const ledger = /^alusathi-farm-ledger-v1(?:-(.+))?$/.exec(key);
  if (ledger) {
    if (workspace && ledger[1] && ledger[1] !== workspace) throw new Error("wrong_account");
    const rows = JSON.parse(value);
    if (!Array.isArray(rows) || !rows.every(validLedgerRow)) throw new Error("invalid_backup");
    return;
  }
  const match = /^(alusathi-income-v1-|alusathi-evidence-v2:|alusathi-transport-account-v2:)([^:]+)/.exec(key);
  if (!match) return;
  if (workspace && match[2] !== workspace) throw new Error("wrong_account");
  const data = JSON.parse(value);
  const valid = match[1] === "alusathi-income-v1-"
    ? data && typeof data === "object" && !Array.isArray(data) &&
      Object.values<{values: unknown; ids: unknown[]}>(data).every((entry) => entry?.values && typeof entry.values === "object" &&
        !Array.isArray(entry.values) && Array.isArray(entry.ids) && entry.ids.every((id: unknown) => typeof id === "string"))
    : Array.isArray(data) && data.every(item => item && typeof item === "object" && !Array.isArray(item));
  if (!valid) throw new Error("invalid_backup");
}

export function parseBackup(raw: string, workspace?: string): { key: string; value: string }[] {
  if (new TextEncoder().encode(raw).length > MAX_BACKUP_BYTES) throw new Error("backup_too_large");
  const doc = JSON.parse(raw);
  if (![1,2].includes(doc.version) || !Array.isArray(doc.records) || doc.records.length > 128) throw new Error("invalid_backup");
  if (doc.version === 2 && (typeof doc.workspace !== "string" || (workspace && workspace !== doc.workspace) ||
      doc.checksum !== checksum(doc.records))) throw new Error("invalid_backup");
  const seen = new Set<string>();
  for (const row of doc.records) {
    if (!row || !savedKey(row.key) || typeof row.value !== "string" || row.value.length > 6 * 1024 * 1024 || seen.has(row.key)) throw new Error("invalid_backup");
    checkFinancial(row.key, row.value, workspace ?? doc.workspace);
    seen.add(row.key);
  }
  return doc.records;
}

export class DeviceStore {
  records = new Map<string, SavedRecord>();
  conflicts = new Map<string, CloudRecord>();
  pending = new Map<string, SavedRecord>();
  error = false;
  private running: Promise<void> | null = null;
  private clock = 0;
  readonly workspace: string;
  private driver: RecordDriver;
  private mirror: Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
  private changed: () => void;
  constructor(
    workspace: string, driver: RecordDriver,
    mirror: Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">,
    changed: () => void = () => {},
  ) { this.workspace = workspace; this.driver = driver; this.mirror = mirror; this.changed = changed; }

  attachMirror(mirror: DeviceStore["mirror"], changed: () => void) { this.mirror = mirror; this.changed = changed; }

  async open() {
    for (const row of await this.driver.load(this.workspace)) {
      if (!validRecord(row)) continue;
      const old = this.records.get(row.key);
      if (!old || old.clock <= row.clock) this.records.set(row.key, row);
      this.clock = Math.max(this.clock, row.clock);
    }
    for (const row of this.records.values()) {
      // A committed generation wins over a stale or partially restored browser mirror.
      if (row.value === null) this.mirror.removeItem(row.key);
      else this.mirror.setItem(row.key, row.value);
    }
    for (let i = 0; i < this.mirror.length; i++) {
      const key = this.mirror.key(i);
      if (key && savedKey(key) && !this.records.has(key)) this.write(key, this.mirror.getItem(key));
    }
    await this.flush();
  }

  write(key: string, value: string | null) {
    if (!savedKey(key)) return;
    if (value !== null && value.length > 6 * 1024 * 1024) throw new Error("record_too_large");
    const previous = this.records.get(key);
    if (previous?.value === value) return;
    const row: SavedRecord = { key, value, revision: crypto.randomUUID(), clock: this.clock = Math.max(Date.now(), this.clock + 1), serverVersion: previous?.serverVersion ?? 0, dirty: true };
    this.error = false;
    this.records.set(key, row); this.pending.set(key, row); this.changed();
  }

  flush(): Promise<void> {
    if (this.running) return this.running;
    if (!this.pending.size) return Promise.resolve();
    this.running = (async () => {
      try {
        while (this.pending.size) {
          const batch = [...this.pending.values()];
          await this.driver.save(this.workspace, batch);
          for (const row of batch) if (this.pending.get(row.key) === row) this.pending.delete(row.key);
        }
        this.error = false;
      } catch (error) { this.error = true; throw error; }
      finally { this.running = null; this.changed(); }
    })();
    return this.running;
  }

  async import(records: { key: string; value: string }[]) {
    for (const row of records) checkFinancial(row.key, row.value, this.workspace);
    const batch = records.map(({ key, value }) => ({ key, value, revision: crypto.randomUUID(), clock: this.clock = Math.max(Date.now(), this.clock + 1), serverVersion: this.records.get(key)?.serverVersion ?? 0, dirty: true }));
    if (batch.some(row => !validRecord(row))) throw new Error("invalid_backup");
    await this.flush();
    await this.driver.save(this.workspace, batch);
    for (const row of batch) { this.records.set(row.key, row); this.mirror.setItem(row.key, row.value); }
    this.changed();
  }

  backup() {
    const records = [...this.records.values()].filter(row => row.value !== null).map(({ key, value }) => ({ key, value }));
    return JSON.stringify({ version: 2, workspace: this.workspace, createdAt: new Date().toISOString(), records, checksum: checksum(records) });
  }

  async applyRemote(row: CloudRecord) {
    if (!savedKey(row.record_key) || !Number.isSafeInteger(row.version) || row.version < 0 || row.value !== null && typeof row.value !== "string") throw new Error("invalid_remote_record");
    const previous = this.records.get(row.record_key)?.revision;
    const saved: SavedRecord = { key: row.record_key, value: row.value, serverVersion: row.version, dirty: false, revision: crypto.randomUUID(), clock: this.clock = Math.max(Date.now(), this.clock + 1) };
    if (!validRecord(saved)) throw new Error("invalid_remote_record");
    await this.driver.save(this.workspace, [saved]);
    if (this.records.get(row.record_key)?.revision !== previous) { this.conflicts.set(row.record_key, row); return false; }
    this.records.set(saved.key, saved); this.pending.delete(saved.key); this.conflicts.delete(saved.key);
    if (saved.value === null) this.mirror.removeItem(saved.key); else this.mirror.setItem(saved.key, saved.value);
    this.changed(); return true;
  }

  async sync(cloud: CloudDriver, pull: boolean) {
    await this.flush();
    let received = 0;
    if (pull) for (const remote of await cloud.list()) {
      const local = this.records.get(remote.record_key);
      if (local?.dirty && local.value !== remote.value) {
        if (local.serverVersion !== remote.version) this.conflicts.set(remote.record_key, remote);
      } else if (!local || remote.version !== local.serverVersion || local.dirty) {
        if (await this.applyRemote(remote)) received++;
      }
    }
    for (const local of [...this.records.values()]) {
      if (!local.dirty || this.conflicts.has(local.key)) continue;
      const response = await cloud.put(local.key, local.value, local.serverVersion);
      if (response.conflict) { this.conflicts.set(local.key, response); continue; }
      // A later local edit must remain queued even if this older request succeeded.
      const current = this.records.get(local.key);
      if (current?.revision === local.revision) {
        const acknowledged = { ...current, serverVersion: response.version, dirty: false };
        await this.driver.save(this.workspace, [acknowledged]);
        const after = this.records.get(local.key);
        if (after?.revision === local.revision) this.records.set(local.key, acknowledged);
        else if (after) { const rebased = { ...after, serverVersion: response.version }; this.records.set(local.key, rebased); this.pending.set(local.key, rebased); }
      } else if (current) {
        const rebased = { ...current, serverVersion: response.version };
        this.records.set(local.key, rebased); this.pending.set(local.key, rebased);
      }
    }
    await this.flush(); this.changed(); return received;
  }

  async keepLocal(key: string, cloud: CloudDriver) {
    const remote = this.conflicts.get(key), local = this.records.get(key);
    if (!remote || !local) return;
    const result = await cloud.put(key, local.value, remote.version);
    if (result.conflict) { this.conflicts.set(key, result); throw new Error("conflict_changed"); }
    // Retain edits made while the request was running.
    const current = this.records.get(key)!;
    const saved = { ...current, serverVersion: result.version, dirty: current.revision !== local.revision };
    await this.driver.save(this.workspace, [saved]);
    const after = this.records.get(key);
    if (after?.revision === saved.revision) this.records.set(key, saved);
    else if (after) { const rebased = { ...after, serverVersion: result.version }; this.records.set(key, rebased); this.pending.set(key, rebased); }
    this.conflicts.delete(key); await this.flush(); this.changed();
  }
}
