import { z } from 'zod';
import { FlowDefinitionError } from './flow-errors.js';
import {
  VALUE_TYPE,
  type CommandRef,
  type FieldConfig,
  type FlowConfig,
  type FlowDefinition,
  type FlowParam,
  type FlowState,
  type InputField,
  type InputSpec,
  type ParamConfig,
  type StepConfig,
  type StepDefinition,
} from './flow.models.js';
import { StatePath } from './state-path.js';

/**
 * Checks a flow config (a `*.flow.ts` file) and turns it into a FlowDefinition, or throws FlowDefinitionError saying
 * where (`flow "hello": steps[0] "printed".input["text"]: …`). Shape with zod; then what zod can't see: unique keys
 * (a step's key defaults to its command's name), `from` paths that start with a param or an EARLIER step, commands
 * that have an `execute` method. Field functions are plain JS and are not looked into.
 */
export class FlowValidator {
  /**
   * Step keys and param names become state properties and the first part of paths, so they must be plain
   * identifiers. A regex is the clearest way to say that (it's a rule about characters, not about structure).
   */
  private static readonly IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_-]*$/;
  private static readonly IDENTIFIER_RULE = 'letters, digits, _ and - only, not starting with a digit or -';
  private static readonly identifier = z.string().regex(FlowValidator.IDENTIFIER, FlowValidator.IDENTIFIER_RULE);
  private static readonly int = (min: number) => z.number().int().min(min);

  private static readonly field = z.union([
    z.strictObject({ from: z.string(), optional: z.boolean().optional() }),
    z.strictObject({ value: z.unknown() }),
    z.custom<(state: FlowState) => unknown>((v) => typeof v === 'function', 'a field is { from }, { value } or a function (state) => value'),
  ]);

  private static readonly schema = z.strictObject({
    name: FlowValidator.identifier,
    description: z.string().optional(),
    tags: z.record(z.string(), z.string()).optional(),
    retries: FlowValidator.int(0).optional(),
    retryDelaySeconds: FlowValidator.int(0).optional(),
    retryBackoff: z.boolean().optional(),
    timeoutSeconds: FlowValidator.int(1).optional(),
    params: z
      .record(
        FlowValidator.identifier,
        z.strictObject({
          required: z.boolean().optional(),
          type: z.enum(VALUE_TYPE).optional(),
          default: z.unknown().optional(),
          description: z.string().optional(),
        }),
      )
      .optional(),
    steps: z
      .array(
        z.strictObject({
          key: FlowValidator.identifier.optional(),
          command: z.custom<CommandRef>((v) => FlowValidator.isCommand(v), 'must be a command class (with execute()) or a command object'),
          inputFrom: z.string().optional(),
          input: z.record(z.string(), FlowValidator.field).optional(),
          description: z.string().optional(),
          retries: FlowValidator.int(0).optional(),
          timeoutMs: FlowValidator.int(1).optional(),
          retryDelayMs: FlowValidator.int(0).optional(),
          maxRetryDelayMs: FlowValidator.int(0).optional(),
        }),
      )
      .min(1, 'a flow needs at least one step'),
  });

  public validate(config: FlowConfig): FlowDefinition {
    const label = typeof config?.name === 'string' && config.name ? config.name : 'flow';
    const parsed = FlowValidator.schema.safeParse(config);
    if (!parsed.success) throw new FlowDefinitionError(z.prettifyError(parsed.error).split('\n').join(' '), label);

    const params = Object.entries(config.params ?? {}).map(([name, p]) => this.param(label, name, p));
    const known = new Set(params.map((p) => p.name));
    const steps = config.steps.map((step, index) => {
      const definition = this.step(label, index, step, known);
      known.add(definition.key);
      return definition;
    });
    const queue = Object.fromEntries(
      Object.entries({ retries: config.retries, retryDelaySeconds: config.retryDelaySeconds, retryBackoff: config.retryBackoff, timeoutSeconds: config.timeoutSeconds }).filter(([, v]) => v !== undefined),
    );
    return {
      name: config.name,
      queue,
      tags: { ...config.tags },
      params,
      steps,
      ...(config.description ? { description: config.description } : {}),
    };
  }

  /** A class whose prototype has execute(), or an object with execute(). */
  public static isCommand(value: unknown): value is CommandRef {
    if (typeof value === 'function') return typeof (value as { prototype?: { execute?: unknown } }).prototype?.execute === 'function';
    return value !== null && typeof value === 'object' && typeof (value as { execute?: unknown }).execute === 'function';
  }

  /** Class name, the name of a FunctionCommand, or the object's class name. */
  public static commandName(command: CommandRef): string {
    if (typeof command === 'function') return command.name || 'AnonymousCommand';
    const named = (command as { name?: unknown }).name;
    return typeof named === 'string' && named ? named : (command.constructor?.name ?? 'Command');
  }

  private param(label: string, name: string, p: ParamConfig): FlowParam {
    const required = p.required ?? false;
    if (required && p.default !== undefined) throw new FlowDefinitionError(`params.${name}: required and a default don't go together`, label);
    return { name, required, type: p.type ?? VALUE_TYPE.STRING, ...(p.default !== undefined ? { default: structuredClone(p.default) } : {}) };
  }

  private step(label: string, index: number, step: StepConfig, known: ReadonlySet<string>): StepDefinition {
    const { key: givenKey, command, inputFrom, input, description, ...options } = step;
    const commandName = FlowValidator.commandName(command as CommandRef);
    const key = givenKey ?? commandName;
    const where = `steps[${index}] "${key}"`;
    if (!FlowValidator.IDENTIFIER.test(key)) {
      throw new FlowDefinitionError(`${where}: the command's name can't be a key (${FlowValidator.IDENTIFIER_RULE}) - give the step a key`, label);
    }
    if (known.has(key)) {
      throw new FlowDefinitionError(`${where}: the key is already used by a param or an earlier step${givenKey ? '' : ' (the same command twice? give the steps their own keys)'}`, label);
    }
    if (inputFrom !== undefined) this.reference(label, `${where}.inputFrom`, inputFrom, known);
    const fields = Object.entries(input ?? {}).map(([name, field]) => this.field(label, `${where}.input["${name}"]`, name, field, known));
    const spec: InputSpec | undefined = inputFrom === undefined && input === undefined ? undefined : { ...(inputFrom !== undefined ? { from: inputFrom } : {}), fields };
    return {
      key,
      command: command as CommandRef,
      commandName,
      options: Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined)),
      ...(spec ? { input: spec } : {}),
      ...(description ? { description } : {}),
    };
  }

  private field(label: string, where: string, name: string, field: FieldConfig, known: ReadonlySet<string>): InputField {
    if (!StatePath.split(name)) throw new FlowDefinitionError(`${where}: the name must be a name or a dotted path (a.b)`, label);
    if (typeof field === 'function') return { name, compute: field };
    if ('from' in field) {
      this.reference(label, where, field.from, known);
      return { name, from: field.from, optional: field.optional ?? false };
    }
    return { name, value: structuredClone(field.value) };
  }

  /** A path must start with a param or an earlier step's key. */
  private reference(label: string, where: string, path: string, known: ReadonlySet<string>): void {
    const segments = StatePath.split(path);
    if (!segments) throw new FlowDefinitionError(`${where}: "${path}" is not a valid path (names joined with ".")`, label);
    if (!known.has(segments[0]!)) {
      throw new FlowDefinitionError(`${where}: "${path}" - "${segments[0]}" is neither a param nor an earlier step (known: ${[...known].join(', ') || 'nothing'})`, label);
    }
  }
}
