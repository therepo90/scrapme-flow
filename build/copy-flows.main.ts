/**
 * Build step after tsc (npm run build): copies src/**\/*.flow.xml and examples/**\/*.flow.xml into dist/.
 *   node --import tsx build/copy-flows.main.ts
 */
import { fileURLToPath } from 'node:url';
import { FlowXmlCopier } from './flow-xml-copier.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT_DIR = fileURLToPath(new URL('../dist', import.meta.url));
const SOURCE_DIRS = ['src', 'examples'];

const copied = await new FlowXmlCopier(ROOT, OUT_DIR).copy(SOURCE_DIRS);
if (copied.length === 0) {
  console.error('no *.flow.xml found - the built app would miss its flows');
  process.exit(1);
}
for (const file of copied) console.log(`  flow → dist/${file}`);
