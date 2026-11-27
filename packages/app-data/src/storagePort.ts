export interface IKeyValueStorage {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

export class MemoryKeyValueStorage implements IKeyValueStorage {
  private readonly store = new Map<string, string>()

  constructor(initial?: Record<string, string>) {
    if (initial) {
      for (const [k, v] of Object.entries(initial)) {
        this.store.set(k, v)
      }
    }
  }

  async getItem(key: string): Promise<string | null> {
    return this.store.has(key) ? (this.store.get(key) ?? null) : null
  }

  async setItem(key: string, value: string): Promise<void> {
    this.store.set(key, value)
  }

  async removeItem(key: string): Promise<void> {
    this.store.delete(key)
  }

  snapshot(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const [k, v] of this.store.entries()) {
      out[k] = v
    }
    return out
  }
}
