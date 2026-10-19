import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FlowDefinitionError } from './flow-errors.ts';
import { FlowXmlParser } from './flow-xml-parser.ts';
import { ERROR_CODE, VALUE_TYPE } from './flow.models.ts';

const VALID = `<?xml version="1.0" encoding="UTF-8"?>
<!-- a comment -->
<flow name="example" xmlns="https://example.test/flow">
  <description>
    Scrape   and
    store.
  </description>
  <tag name="source" value="test"/>
  <param name="url" required="true"/>
  <param name="retries" type="number" default="3"/>
  <step key="page" command="ScrapePage" retries="2" timeoutMs="5000">
    <description>render it</description>
    <input>
      <field name="url" from="url"/>
      <field name="headers.Accept-Language" value="pl-PL"/>
    </input>
  </step>
  <step key="saved" command="SaveDocument" retryDelayMs="10" maxRetryDelayMs="100">
    <input from="page">
      <field name="id" template="doc:{page.jobId}"/>
      <field name="flags" value='{"a":true}' type="json"/>
      <field name="maybe" from="page.extra" optional="true"/>
    </input>
  </step>
  <step key="all" command="Noop"/>
</flow>`;

/** Asserts a FlowDefinitionError whose message contains `text` (and the line, when given). */
function rejects(xml: string, text: string, line?: number): void {
  const parser = new FlowXmlParser();
  assert.throws(
    () => parser.parse(xml, 'test.flow.xml'),
    (err: unknown) => {
      assert.ok(err instanceof FlowDefinitionError, String(err));
      assert.equal(err.code, ERROR_CODE.FLOW_DEFINITION);
      assert.ok(err.message.includes(text), `"${err.message}" should contain "${text}"`);
      if (line !== undefined) assert.equal(err.source, `test.flow.xml:${line}`);
      return true;
    },
  );
}

describe('FlowXmlParser', () => {
  const parser = new FlowXmlParser();

  describe('parse (valid flow)', () => {
    it('reads name, description, tags, source and params with typed defaults', () => {
      const flow = parser.parse(VALID, 'example.flow.xml');

      assert.equal(flow.name, 'example');
      assert.equal(flow.description, 'Scrape and store.');
      assert.equal(flow.source, 'example.flow.xml');
      assert.deepEqual(flow.tags, { source: 'test' });
      assert.deepEqual(flow.params, [
        { name: 'url', required: true, type: VALUE_TYPE.STRING },
        { name: 'retries', required: false, type: VALUE_TYPE.NUMBER, default: 3 },
      ]);
    });

    it('reads steps in order with their retry/timeout attributes as numbers', () => {
      const flow = parser.parse(VALID);

      assert.deepEqual(
        flow.steps.map((s) => [s.key, s.command, s.options]),
        [
          ['page', 'ScrapePage', { retries: 2, timeoutMs: 5000 }],
          ['saved', 'SaveDocument', { retryDelayMs: 10, maxRetryDelayMs: 100 }],
          ['all', 'Noop', {}],
        ],
      );
      assert.equal(flow.steps[0]?.description, 'render it');
      assert.deepEqual(flow.commands, ['ScrapePage', 'SaveDocument', 'Noop']);
    });

    it('reads inputs: fields with from, value, template, typed json, optional', () => {
      const [page, saved, all] = parser.parse(VALID).steps;

      assert.deepEqual(page?.input, {
        fields: [
          { name: 'url', from: 'url', optional: false },
          { name: 'headers.Accept-Language', value: 'pl-PL' },
        ],
      });
      assert.deepEqual(saved?.input, {
        from: 'page',
        fields: [
          { name: 'id', template: 'doc:{page.jobId}' },
          { name: 'flags', value: { a: true } },
          { name: 'maybe', from: 'page.extra', optional: true },
        ],
      });
      assert.equal(all?.input, undefined, 'no <input> = the whole state');
    });

    it('describes the flow for logs', () => {
      assert.equal(parser.parse(VALID).describe(), 'page (ScrapePage) → saved (SaveDocument) → all (Noop)');
    });
  });

  describe('parse (invalid flow)', () => {
    it('needs exactly one <flow> root', () => {
      rejects('<steps/>', 'exactly one <flow>');
      rejects('<flow name="a"><step key="a" command="X"/></flow><flow name="b"/>', 'exactly one <flow>');
    });

    it('needs at least one step', () => {
      rejects('<flow name="a"></flow>', 'at least one <step>');
    });

    it('refuses unknown elements and says where', () => {
      rejects('<flow name="a">\n\n  <stpe key="a" command="X"/>\n</flow>', '<stpe> is not allowed in <flow>', 3);
    });

    it('refuses unknown and missing attributes', () => {
      rejects('<flow name="a"><step key="a" command="X" waitUntil="load"/></flow>', 'waitUntil');
      rejects('<flow name="a"><step key="a"/></flow>', 'command');
      rejects('<flow><step key="a" command="X"/></flow>', 'name');
    });

    it('refuses stray text (e.g. a broken tag)', () => {
      rejects('<flow name="a">step key="a"<step key="a" command="X"/></flow>', 'unexpected text');
    });

    it('refuses step keys that are not identifiers and numbers that are not numbers', () => {
      rejects('<flow name="a"><step key="my step" command="X"/></flow>', 'letters, digits');
      rejects('<flow name="a"><step key="a" command="X" retries="many"/></flow>', 'retries');
      rejects('<flow name="a"><step key="a" command="X" timeoutMs="0"/></flow>', 'timeoutMs');
    });

    it('refuses a step key used twice or equal to a param', () => {
      rejects('<flow name="a"><step key="a" command="X"/><step key="a" command="Y"/></flow>', 'already used');
      rejects('<flow name="a"><param name="a"/><step key="a" command="X"/></flow>', 'already used');
    });

    it('refuses references to unknown or later steps', () => {
      rejects('<flow name="a"><step key="a" command="X"><input from="b"/></step><step key="b" command="Y"/></flow>', '"b" is neither');
      rejects('<flow name="a"><step key="a" command="X"><input><field name="id" template="x{nope.y}"/></input></step></flow>', '"nope" is neither');
    });

    it('checks fields: exactly one source, type only with value, optional only with from', () => {
      rejects('<flow name="a"><param name="p"/><step key="a" command="X"><input><field name="f"/></input></step></flow>', 'exactly one of');
      rejects('<flow name="a"><param name="p"/><step key="a" command="X"><input><field name="f" from="p" value="1"/></input></step></flow>', 'exactly one of');
      rejects('<flow name="a"><param name="p"/><step key="a" command="X"><input><field name="f" from="p" type="number"/></input></step></flow>', 'type="…" only goes with value');
      rejects('<flow name="a"><step key="a" command="X"><input><field name="f" value="1" optional="true"/></input></step></flow>', 'optional="…" only goes with from');
      rejects('<flow name="a"><step key="a" command="X"><input><field name="a..b" value="1"/></input></step></flow>', 'dotted path');
    });

    it('checks typed values and templates', () => {
      rejects('<flow name="a"><step key="a" command="X"><input><field name="n" value="ten" type="number"/></input></step></flow>', 'not a number');
      rejects('<flow name="a"><step key="a" command="X"><input><field name="b" value="yes" type="boolean"/></input></step></flow>', 'not true or false');
      rejects('<flow name="a"><step key="a" command="X"><input><field name="j" value="{a" type="json"/></input></step></flow>', 'invalid JSON');
      rejects('<flow name="a"><step key="a" command="X"><input><field name="t" template="x{a"/></input></step></flow>', 'never closed');
    });

    it('checks params: before the steps, not required with a default, not twice', () => {
      rejects('<flow name="a"><step key="a" command="X"/><param name="p"/></flow>', 'before the first <step>');
      rejects('<flow name="a"><param name="p" required="true" default="x"/><step key="a" command="X"/></flow>', "don't go together");
      rejects('<flow name="a"><param name="p"/><param name="p"/><step key="a" command="X"/></flow>', 'declared twice');
    });

    it('refuses an empty <input/> and two inputs', () => {
      rejects('<flow name="a"><step key="a" command="X"><input/></step></flow>', 'empty <input/>');
      rejects('<flow name="a"><param name="p"/><step key="a" command="X"><input from="p"/><input from="p"/></step></flow>', 'more than one <input>');
    });
  });
});
