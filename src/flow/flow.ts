import { FlowValidator } from './flow-validator.js';
import type { Command, CommandContext, CommandOptions, FlowConfig, FlowDefinition, FlowParam, FlowQueueOptions, StepDefinition } from './flow.models.js';

/**
 * A flow: an ordered list of steps, each running one command. Write it in a `*.flow.ts` file and export it; the
 * config is checked here (FlowValidator), so a broken flow throws FlowDefinitionError when the file is imported.
 *
 *   export const helloFlow = new Flow({
 *     name: 'hello',
 *     params: { name: { default: 'World' } },
 *     steps: [{ command: PrintMessageCommand, input: { text: (s) => 'Hello, ' + s.name + '!' } }],
 *   });
 *
 * Queue a run of it with `scrapme.flow(helloFlow, { name: 'Ada' })`.
 */
export class Flow implements FlowDefinition {
  public readonly name: string;
  public readonly queue: FlowQueueOptions;
  public readonly tags: Readonly<Record<string, string>>;
  public readonly params: readonly FlowParam[];
  public readonly steps: readonly StepDefinition[];
  public readonly description?: string;

  public constructor(config: FlowConfig) {
    const definition = new FlowValidator().validate(config);
    this.name = definition.name;
    this.queue = Object.freeze({ ...definition.queue });
    this.tags = Object.freeze({ ...definition.tags });
    this.params = Object.freeze([...definition.params]);
    this.steps = Object.freeze([...definition.steps]);
    if (definition.description) this.description = definition.description;
  }

  /** "page (ScrapePageCommand) → report (ParseIncomeStatementCommand) → …" — for logs and CLIs. */
  public describe(): string {
    return this.steps.map((s) => `${s.key} (${s.commandName})`).join(' → ');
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
