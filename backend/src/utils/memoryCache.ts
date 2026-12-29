type Entry = { value: unknown; expiresAt: number; bytes: number };

// Bound both key count and estimated serialized size. Map order tracks least recent use.
export class MemoryCache {
  private readonly entries = new Map<string, Entry>();
  private bytes = 0;

  constructor(private readonly limit = 500, private readonly byteLimit = 16 * 1024 * 1024) {}

  get<T>(key: string): T | undefined {
    const item = this.entries.get(key);
    if (!item) return;
    if (item.expiresAt <= Date.now()) {
      this.delete(key);
      return;
    }
    this.entries.delete(key);
    this.entries.set(key, item);
    return item.value as T;
  }

  set(key: string, value: unknown, ttl: number): void {
    this.delete(key);
    if (ttl <= 0 || this.limit <= 0) return;
    let bytes: number;
    try {
      bytes = Buffer.byteLength(key) + Buffer.byteLength(JSON.stringify(value));
    } catch {
      return;
    }
    if (bytes > this.byteLimit) return;
    const now = Date.now();
    if (this.entries.size >= this.limit || this.bytes + bytes > this.byteLimit) {
      for (const [id, item] of this.entries) {
        if (item.expiresAt <= now) this.delete(id);
      }
    }
    while (this.entries.size >= this.limit || this.bytes + bytes > this.byteLimit) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.delete(oldest);
    }
    this.bytes += bytes;
    this.entries.set(key, { value, expiresAt: now + ttl, bytes });
  }

  delete(key: string): void {
    const item = this.entries.get(key);
    if (!item) return;
    this.bytes -= item.bytes;
    this.entries.delete(key);
  }

  deletePrefix(prefix: string): void {
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) this.delete(key);
    }
  }
}
