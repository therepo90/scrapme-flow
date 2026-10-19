import type { Command, CommandContext, CommandOptions, FlowDefinition, FlowParam, StepDefinition } from './flow.models.js';

/**
 * A flow read from its XML file (FlowXmlParser / Scrapme.flow): an ordered list of steps, each running one
 * registered command. Immutable. Runs with Scrapme.run(flow, input).
 */
export class Flow implements FlowDefinition {
  public readonly name: string;
  public readonly tags: Readonly<Record<string, string>>;
  public readonly params: readonly FlowParam[];
  public readonly steps: readonly StepDefinition[];
  public readonly source: string;
  public readonly description?: string;

  public constructor(definition: FlowDefinition) {
    this.name = definition.name;
    this.tags = Object.freeze({ ...definition.tags });
    this.params = Object.freeze([...definition.params]);
    this.steps = Object.freeze([...definition.steps]);
    this.source = definition.source;
    if (definition.description) this.description = definition.description;
  }

  /** Command names used by the steps (each once). */
  public get commands(): string[] {
    return [...new Set(this.steps.map((s) => s.command))];
  }

  /** "page (ScrapePage) → report (ParseIncomeStatement) → …" — for logs and CLIs. */
  public describe(): string {
    return this.steps.map((s) => `${s.key} (${s.command})`).join(' → ');
  }
}

/** A command made from a function — for small glue steps that need no dependencies. */
export class FunctionCommand<I, O> implements Command<I, O> {
  public constructor(
    public readonly name: string,
    private readonly fn: (input: I, ctx: CommandContext) => Promise<O> | O,
    public readonly options: CommandOptions = {},
  ) {}

  public async execute(input: I, ctx: CommandContext): Promise<O> {
    return this.fn(input, ctx);
  }
}

/** Helpers for building commands without a class. */
export const Commands = {
  /** `Commands.from('total', (s: { items: number[] }) => s.items.reduce((a, b) => a + b, 0))` */
  from<I, O>(name: string, fn: (input: I, ctx: CommandContext) => Promise<O> | O, options: CommandOptions = {}): Command<I, O> {
    return new FunctionCommand(name, fn, options);
  },
};
