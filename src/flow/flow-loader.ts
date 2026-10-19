import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { inject, injectable } from 'inversify';
import { TYPES } from '../di/types.js';
import type { FlowXmlParser } from './flow-xml-parser.js';
import type { Flow } from './flow.js';

/**
 * Reads `*.flow.xml` files. Locate them relative to the code that uses them, so they are found both from
 * source (tsx) and from dist/ (the build copies them):  `new URL('./my.flow.xml', import.meta.url)`.
 */
@injectable()
export class FlowLoader {
  public constructor(@inject(TYPES.FlowXmlParser) private readonly parser: FlowXmlParser) {}

  public async load(file: URL | string): Promise<Flow> {
    const path = file instanceof URL ? fileURLToPath(file) : file;
    let xml: string;
    try {
      xml = await readFile(path, 'utf8');
    } catch (err) {
      throw new Error(`cannot read flow file ${path}: ${(err as Error).message}`, { cause: err });
    }
    return this.parser.parse(xml, path);
  }
}
