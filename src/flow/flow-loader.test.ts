import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, describe, it } from 'node:test';
import { FlowDefinitionError } from './flow-errors.ts';
import { FlowLoader } from './flow-loader.ts';
import { FlowXmlParser } from './flow-xml-parser.ts';

describe('FlowLoader', () => {
  let dir: string;
  const loader = new FlowLoader(new FlowXmlParser());

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'scrapme-flows-'));
    await writeFile(join(dir, 'ok.flow.xml'), '<flow name="ok"><step key="a" command="X"/></flow>');
    await writeFile(join(dir, 'bad.flow.xml'), '<flow name="bad">\n<nope/>\n</flow>');
  });

  after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  describe('load', () => {
    it('reads a flow from a path or a file URL', async () => {
      const byPath = await loader.load(join(dir, 'ok.flow.xml'));
      const byUrl = await loader.load(pathToFileURL(join(dir, 'ok.flow.xml')));

      assert.equal(byPath.name, 'ok');
      assert.equal(byUrl.source, join(dir, 'ok.flow.xml'));
    });

    it('names the file and line of a definition error', async () => {
      await assert.rejects(loader.load(join(dir, 'bad.flow.xml')), (err: unknown) => err instanceof FlowDefinitionError && err.source === `${join(dir, 'bad.flow.xml')}:2`);
    });

    it('says which file it could not read', async () => {
      await assert.rejects(loader.load(join(dir, 'missing.flow.xml')), /cannot read flow file .*missing\.flow\.xml/);
    });
  });
});
