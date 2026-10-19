import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { FlowXmlCopier } from './flow-xml-copier.ts';

describe('FlowXmlCopier', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'scrapme-copier-'));
    for (const [file, text] of [
      ['src/flows/scrape.flow.xml', '<flow name="scrape"/>'],
      ['src/flows/scrape.ts', 'code'],
      ['examples/a/deep/a.flow.xml', '<flow name="a"/>'],
      ['examples/a/notes.xml', '<x/>'],
      ['examples/node_modules/pkg/x.flow.xml', '<flow name="dep"/>'],
    ] as const) {
      await mkdir(join(root, file, '..'), { recursive: true });
      await writeFile(join(root, file), text);
    }
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  describe('copy', () => {
    it('copies every *.flow.xml to the same relative place under the output folder', async () => {
      const copier = new FlowXmlCopier(root, join(root, 'dist'));

      const copied = await copier.copy(['src', 'examples']);

      assert.deepEqual(copied, [join('examples', 'a', 'deep', 'a.flow.xml'), join('src', 'flows', 'scrape.flow.xml')]);
      assert.equal(await readFile(join(root, 'dist', 'src', 'flows', 'scrape.flow.xml'), 'utf8'), '<flow name="scrape"/>');
    });

    it('skips other files and node_modules', async () => {
      const copied = await new FlowXmlCopier(root, join(root, 'dist')).copy(['examples']);

      assert.deepEqual(copied, [join('examples', 'a', 'deep', 'a.flow.xml')]);
    });

    it('returns nothing for a missing source folder', async () => {
      const copied = await new FlowXmlCopier(root, join(root, 'dist')).copy(['nope']);

      assert.deepEqual(copied, []);
    });
  });
});
