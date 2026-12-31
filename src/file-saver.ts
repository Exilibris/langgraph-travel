import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { MemorySaver } from '@langchain/langgraph';

const encode = (_: string, v: unknown) => (v instanceof Uint8Array ? { $bytes: Buffer.from(v).toString('base64') } : v);
const decode = (_: string, v: any) => (typeof v?.$bytes === 'string' ? new Uint8Array(Buffer.from(v.$bytes, 'base64')) : v);

/**
 * MemorySaver that survives a killed process. One writer, small state: enough to
 * show durable resume without a database. Use the Postgres saver for real work.
 */
export class FileSaver extends MemorySaver {
  constructor(private readonly path: string) {
    super();
    if (existsSync(path)) {
      const { storage, writes } = JSON.parse(readFileSync(path, 'utf8'), decode);
      this.storage = storage;
      this.writes = writes;
    }
  }

  override async put(...args: Parameters<MemorySaver['put']>) {
    const config = await super.put(...args);
    this.flush();
    return config;
  }

  override async putWrites(...args: Parameters<MemorySaver['putWrites']>) {
    await super.putWrites(...args);
    this.flush();
  }

  /** Write aside, then rename: a crash leaves the old file or the new one, never half of one. */
  private flush() {
    mkdirSync(dirname(this.path), { recursive: true });
    // Uint8Array has no toJSON, so the replacer sees it before it is expanded.
    writeFileSync(`${this.path}.tmp`, JSON.stringify({ storage: this.storage, writes: this.writes }, (k, v) => encode(k, v)));
    renameSync(`${this.path}.tmp`, this.path);
  }
}
