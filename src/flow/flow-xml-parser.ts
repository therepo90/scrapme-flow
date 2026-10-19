import { load } from 'cheerio/slim';
import { injectable } from 'inversify';
import { z } from 'zod';
import { FlowDefinitionError } from './flow-errors.js';
import { FLOW_ELEMENT, XML_NODE_TYPE, type FlowElement, type XmlNode } from './flow-xml.models.js';
import { Flow } from './flow.js';
import { VALUE_TYPE, type CommandOptions, type FlowParam, type InputField, type InputSpec, type StepDefinition, type ValueType } from './flow.models.js';
import { StatePath } from './state-path.js';
import { Template } from './template.js';
import { normalizeSpace } from '../util/text.js';

/**
 * Reads a flow from XML (format: docs/FLOWS.md) with cheerio in XML mode and checks everything that can be
 * checked without running it: known elements and attributes (zod), unique step keys, numbers, and that every
 * path (`from`, template placeholders) starts with a `<param>` or an EARLIER step. Throws FlowDefinitionError
 * with file and line. Whether the commands exist is checked against the registry (Scrapme.flow / FlowRunner).
 *
 *   <flow name="example">
 *     <param name="url" required="true"/>
 *     <step key="page" command="ScrapePage"><input><field name="url" from="url"/></input></step>
 *   </flow>
 */
@injectable()
export class FlowXmlParser {
  /**
   * Step keys and param names become state properties and the first part of paths, so they must be plain
   * identifiers. A regex is the clearest way to say that (it's a rule about characters, not about structure).
   */
  private static readonly IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_-]*$/;
  private static readonly XMLNS = 'xmlns';
  private static readonly TRUE = 'true';
  private static readonly FALSE = 'false';
  private static readonly bool = z.enum([FlowXmlParser.TRUE, FlowXmlParser.FALSE]).transform((v) => v === FlowXmlParser.TRUE);
  private static readonly identifier = z.string().regex(FlowXmlParser.IDENTIFIER, 'letters, digits, _ and - only, not starting with a digit or -');
  private static readonly int = (min: number) => z.coerce.number().int().min(min);

  private static readonly ATTRIBUTES = {
    flow: z.strictObject({ name: z.string().trim().min(1) }),
    description: z.strictObject({}),
    tag: z.strictObject({ name: z.string().trim().min(1), value: z.string() }),
    param: z.strictObject({
      name: FlowXmlParser.identifier,
      required: FlowXmlParser.bool.optional(),
      type: z.enum(VALUE_TYPE).optional(),
      default: z.string().optional(),
    }),
    step: z.strictObject({
      key: FlowXmlParser.identifier,
      command: z.string().trim().min(1),
      retries: FlowXmlParser.int(0).optional(),
      timeoutMs: FlowXmlParser.int(1).optional(),
      retryDelayMs: FlowXmlParser.int(0).optional(),
      maxRetryDelayMs: FlowXmlParser.int(0).optional(),
    }),
    input: z.strictObject({ from: z.string().optional() }),
    field: z.strictObject({
      name: z.string(),
      from: z.string().optional(),
      value: z.string().optional(),
      template: z.string().optional(),
      type: z.enum(VALUE_TYPE).optional(),
      optional: FlowXmlParser.bool.optional(),
    }),
  } satisfies Record<FlowElement, z.ZodType>;

  /** Which elements may appear inside which. */
  private static readonly CHILDREN: Record<FlowElement, readonly FlowElement[]> = {
    flow: [FLOW_ELEMENT.DESCRIPTION, FLOW_ELEMENT.TAG, FLOW_ELEMENT.PARAM, FLOW_ELEMENT.STEP],
    description: [],
    tag: [],
    param: [],
    step: [FLOW_ELEMENT.DESCRIPTION, FLOW_ELEMENT.INPUT],
    input: [FLOW_ELEMENT.FIELD],
    field: [],
  };

  /** `source` names the file in error messages. */
  public parse(xml: string, source = 'inline flow XML'): Flow {
    const doc = new XmlDocument(xml, source);
    const $ = load(xml, { xml: { xmlMode: true, withStartIndices: true } });
    const roots: XmlNode[] = $.root().children().toArray();
    const root = roots[0];
    if (roots.length !== 1 || root?.name !== FLOW_ELEMENT.FLOW) {
      throw doc.error(root, `the document must have exactly one <${FLOW_ELEMENT.FLOW}> root element`);
    }
    const flowAttrs = this.attributes(doc, root, FLOW_ELEMENT.FLOW);
    const children = this.children(doc, root, FLOW_ELEMENT.FLOW);

    const tags: Record<string, string> = {};
    const params: FlowParam[] = [];
    const steps: StepDefinition[] = [];
    const known = new Set<string>();
    let description: string | undefined;
    for (const node of children) {
      switch (node.name) {
        case FLOW_ELEMENT.DESCRIPTION:
          description = this.description(doc, node);
          break;
        case FLOW_ELEMENT.TAG: {
          const tag = this.attributes(doc, node, FLOW_ELEMENT.TAG);
          this.children(doc, node, FLOW_ELEMENT.TAG);
          tags[tag.name] = tag.value;
          break;
        }
        case FLOW_ELEMENT.PARAM: {
          if (steps.length > 0) throw doc.error(node, `<${FLOW_ELEMENT.PARAM}> must come before the first <${FLOW_ELEMENT.STEP}>`);
          const param = this.param(doc, node);
          if (known.has(param.name)) throw doc.error(node, `"${param.name}" is declared twice`);
          known.add(param.name);
          params.push(param);
          break;
        }
        case FLOW_ELEMENT.STEP: {
          const step = this.step(doc, node, known);
          if (known.has(step.key)) throw doc.error(node, `step key "${step.key}" is already used by a param or an earlier step`);
          known.add(step.key);
          steps.push(step);
          break;
        }
        default:
          this.text(doc, node);
      }
    }
    if (steps.length === 0) throw doc.error(root, `a flow needs at least one <${FLOW_ELEMENT.STEP}>`);
    return new Flow({ name: flowAttrs.name, tags, params, steps, source, ...(description ? { description } : {}) });
  }

  /** Free text, whitespace squashed (shown by tools, ignored by the runner). */
  private description(doc: XmlDocument, node: XmlNode): string {
    this.attributes(doc, node, FLOW_ELEMENT.DESCRIPTION);
    this.children(doc, node, FLOW_ELEMENT.DESCRIPTION);
    return normalizeSpace(textOf(node));
  }

  private param(doc: XmlDocument, node: XmlNode): FlowParam {
    const a = this.attributes(doc, node, FLOW_ELEMENT.PARAM);
    this.children(doc, node, FLOW_ELEMENT.PARAM);
    const type = a.type ?? VALUE_TYPE.STRING;
    if (a.required && a.default !== undefined) throw doc.error(node, `param "${a.name}": required="true" and a default don't go together`);
    return {
      name: a.name,
      required: a.required ?? false,
      type,
      ...(a.default !== undefined ? { default: this.typed(doc, node, a.default, type) } : {}),
    };
  }

  private step(doc: XmlDocument, node: XmlNode, known: ReadonlySet<string>): StepDefinition {
    const { key, command, ...options } = this.attributes(doc, node, FLOW_ELEMENT.STEP);
    const children = this.children(doc, node, FLOW_ELEMENT.STEP);
    const inputs = children.filter((n) => n.name === FLOW_ELEMENT.INPUT);
    if (inputs.length > 1) throw doc.error(inputs[1], `step "${key}" has more than one <${FLOW_ELEMENT.INPUT}>`);
    const input = inputs[0] ? this.input(doc, inputs[0], key, known) : undefined;
    const described = children.find((n) => n.name === FLOW_ELEMENT.DESCRIPTION);
    const description = described ? this.description(doc, described) : undefined;
    const policy: CommandOptions = Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined));
    return { key, command, options: policy, ...(input ? { input } : {}), ...(description ? { description } : {}) };
  }

  private input(doc: XmlDocument, node: XmlNode, step: string, known: ReadonlySet<string>): InputSpec {
    const a = this.attributes(doc, node, FLOW_ELEMENT.INPUT);
    if (a.from !== undefined) this.reference(doc, node, a.from, step, known);
    const fields = this.children(doc, node, FLOW_ELEMENT.INPUT).map((f) => this.field(doc, f, step, known));
    if (a.from === undefined && fields.length === 0) throw doc.error(node, `step "${step}": an empty <${FLOW_ELEMENT.INPUT}/> — give it from="…" or <${FLOW_ELEMENT.FIELD}>s, or leave it out to pass the whole state`);
    return { ...(a.from !== undefined ? { from: a.from } : {}), fields };
  }

  private field(doc: XmlDocument, node: XmlNode, step: string, known: ReadonlySet<string>): InputField {
    const a = this.attributes(doc, node, FLOW_ELEMENT.FIELD);
    this.children(doc, node, FLOW_ELEMENT.FIELD);
    if (!StatePath.split(a.name)) throw doc.error(node, `field name "${a.name}" must be a name or a dotted path (a.b)`);
    const sources = [a.from, a.value, a.template].filter((s) => s !== undefined);
    if (sources.length !== 1) throw doc.error(node, `field "${a.name}" needs exactly one of from="…", value="…", template="…"`);
    if (a.type !== undefined && a.value === undefined) throw doc.error(node, `field "${a.name}": type="…" only goes with value="…"`);
    if (a.optional !== undefined && a.from === undefined) throw doc.error(node, `field "${a.name}": optional="…" only goes with from="…"`);
    if (a.from !== undefined) {
      this.reference(doc, node, a.from, step, known);
      return { name: a.name, from: a.from, optional: a.optional ?? false };
    }
    if (a.template !== undefined) {
      let template: Template;
      try {
        template = Template.parse(a.template);
      } catch (err) {
        throw doc.error(node, (err as Error).message);
      }
      for (const path of template.paths) this.reference(doc, node, path, step, known);
      return { name: a.name, template: a.template };
    }
    return { name: a.name, value: this.typed(doc, node, a.value ?? '', a.type ?? VALUE_TYPE.STRING) };
  }

  /** A path must start with a param or an earlier step's key. */
  private reference(doc: XmlDocument, node: XmlNode, path: string, step: string, known: ReadonlySet<string>): void {
    const segments = StatePath.split(path);
    if (!segments) throw doc.error(node, `"${path}" is not a valid path (names joined with ".")`);
    if (!known.has(segments[0]!)) {
      throw doc.error(node, `step "${step}" uses "${path}", but "${segments[0]}" is neither a <${FLOW_ELEMENT.PARAM}> nor an earlier step (known: ${[...known].join(', ') || 'nothing'})`);
    }
  }

  private typed(doc: XmlDocument, node: XmlNode, raw: string, type: ValueType): unknown {
    switch (type) {
      case VALUE_TYPE.STRING:
        return raw;
      case VALUE_TYPE.NUMBER: {
        const n = raw.trim() === '' ? Number.NaN : Number(raw);
        if (!Number.isFinite(n)) throw doc.error(node, `"${raw}" is not a number`);
        return n;
      }
      case VALUE_TYPE.BOOLEAN: {
        const parsed = FlowXmlParser.bool.safeParse(raw);
        if (!parsed.success) throw doc.error(node, `"${raw}" is not ${FlowXmlParser.TRUE} or ${FlowXmlParser.FALSE}`);
        return parsed.data;
      }
      case VALUE_TYPE.JSON:
        try {
          return JSON.parse(raw) as unknown;
        } catch (err) {
          throw doc.error(node, `invalid JSON: ${(err as Error).message}`);
        }
    }
  }

  private attributes<E extends FlowElement>(doc: XmlDocument, node: XmlNode, element: E): z.output<(typeof FlowXmlParser.ATTRIBUTES)[E]> {
    const attribs = Object.fromEntries(Object.entries(node.attribs ?? {}).filter(([k]) => !k.startsWith(FlowXmlParser.XMLNS)));
    const parsed = FlowXmlParser.ATTRIBUTES[element].safeParse(attribs);
    if (!parsed.success) throw doc.error(node, `<${element}>: ${z.prettifyError(parsed.error).split('\n').join(' ')}`);
    return parsed.data as z.output<(typeof FlowXmlParser.ATTRIBUTES)[E]>;
  }

  /** The element children of `node`; only allowed elements, whitespace and comments (text in <description>). */
  private children(doc: XmlDocument, node: XmlNode, element: FlowElement): XmlNode[] {
    const allowed = FlowXmlParser.CHILDREN[element];
    const out: XmlNode[] = [];
    for (const child of node.children ?? []) {
      if (child.type === XML_NODE_TYPE.TAG) {
        if (!(allowed as readonly string[]).includes(child.name ?? '')) {
          throw doc.error(child, `<${child.name}> is not allowed in <${element}>${allowed.length ? ` (allowed: ${allowed.map((a) => `<${a}>`).join(' ')})` : ''}`);
        }
        out.push(child);
      } else if (element !== FLOW_ELEMENT.DESCRIPTION) {
        this.text(doc, child);
      }
    }
    return out;
  }

  /** Text between elements must be whitespace (a typo like a missing "<" would otherwise vanish silently). */
  private text(doc: XmlDocument, node: XmlNode): void {
    if (node.type === XML_NODE_TYPE.COMMENT || node.type === XML_NODE_TYPE.DIRECTIVE) return;
    if (node.type === XML_NODE_TYPE.TEXT && (node.data ?? '').trim() === '') return;
    throw doc.error(node, `unexpected ${node.type === XML_NODE_TYPE.TAG ? `<${node.name}>` : `text "${(node.data ?? '').trim().slice(0, 40)}"`}`);
  }
}

/** The XML text + where it came from, to point errors at a line. */
class XmlDocument {
  private static readonly NEWLINE = '\n';

  public constructor(
    private readonly xml: string,
    private readonly source: string,
  ) {}

  public error(node: XmlNode | undefined, message: string): FlowDefinitionError {
    const index = node?.startIndex;
    const where = typeof index === 'number' ? `${this.source}:${this.xml.slice(0, index).split(XmlDocument.NEWLINE).length}` : this.source;
    return new FlowDefinitionError(message, where);
  }
}

/** All text inside a node (text and CDATA, recursively). */
function textOf(node: XmlNode): string {
  if (node.type === XML_NODE_TYPE.TEXT) return node.data ?? '';
  return (node.children ?? []).map(textOf).join('');
}
