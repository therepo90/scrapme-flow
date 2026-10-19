import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { FLOW_FILE_SUFFIX } from '../src/flow/flow-xml.models.js';

/**
 * tsc only emits .js/.d.ts, but flows are `*.flow.xml` files next to the code that loads them
 * (`new URL('./x.flow.xml', import.meta.url)`). After `tsc`, this copies every flow file of the given source
 * folders to the same relative place under the output folder, so dist/ finds them exactly like src/ does.
 */
export class FlowXmlCopier {
  private static readonly SKIPPED_DIRS = new Set(['node_modules', 'dist', '.git']);

  public constructor(
    private readonly root: string,
    private readonly outDir: string,
  ) {}

  /** Copies and returns the copied paths (relative to root), sorted. */
  public async copy(sourceDirs: readonly string[]): Promise<string[]> {
    const copied: string[] = [];
    for (const dir of sourceDirs) {
      for (const file of await this.find(join(this.root, dir))) {
        const rel = relative(this.root, file);
        const target = join(this.outDir, rel);
        await mkdir(dirname(target), { recursive: true });
        await copyFile(file, target);
        copied.push(rel);
      }
    }
    return copied.sort();
  }

  private async find(dir: string): Promise<string[]> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return [];
    }
    const found: string[] = [];
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory() && !FlowXmlCopier.SKIPPED_DIRS.has(entry.name)) found.push(...(await this.find(path)));
      else if (entry.isFile() && entry.name.endsWith(FLOW_FILE_SUFFIX)) found.push(path);
    }
    return found;
  }
}
