import { injectable } from 'inversify';
import { FlowDefinitionError } from './flow-errors.js';
import { ERROR_CODE, type CommandMap, type CommandRef, type FlowDefinition } from './flow.models.js';

/**
 * Command names used in flow XML (`<step command="ScrapePage">`) → command classes or instances. The built-in
 * commands are registered by the container; yours come from Scrapme.create({ commands }) or register().
 */
@injectable()
export class CommandRegistry {
  private readonly commands = new Map<string, CommandRef>();

  /** Throws when the name is taken — replacing a command must be explicit (`replace`). */
  public register(name: string, command: CommandRef<never, unknown>): this {
    if (!name.trim()) throw new TypeError('a command needs a name');
    if (this.commands.has(name)) throw new TypeError(`command "${name}" is already registered (use replace() to swap it)`);
    this.commands.set(name, command as CommandRef);
    return this;
  }

  public registerAll(commands: CommandMap): this {
    for (const [name, command] of Object.entries(commands)) this.register(name, command);
    return this;
  }

  /** Swap a registered command (tests, custom implementations). */
  public replace(name: string, command: CommandRef<never, unknown>): this {
    if (!this.commands.has(name)) throw new TypeError(`command "${name}" is not registered`);
    this.commands.set(name, command as CommandRef);
    return this;
  }

  public has(name: string): boolean {
    return this.commands.has(name);
  }

  public names(): string[] {
    return [...this.commands.keys()].sort();
  }

  public get(name: string): CommandRef {
    const command = this.commands.get(name);
    if (!command) throw new FlowDefinitionError(`unknown command "${name}" (registered: ${this.names().join(', ')})`, name, ERROR_CODE.UNKNOWN_COMMAND);
    return command;
  }

  /** Every command of the flow is registered — call before running, so a typo fails before any work is done. */
  public check(flow: FlowDefinition): void {
    const missing = [...new Set(flow.steps.map((s) => s.command))].filter((name) => !this.commands.has(name));
    if (missing.length > 0) {
      throw new FlowDefinitionError(
        `flow "${flow.name}" uses unknown command(s) ${missing.map((m) => `"${m}"`).join(', ')} (registered: ${this.names().join(', ')}; add yours with Scrapme.create({ commands }))`,
        flow.source,
        ERROR_CODE.UNKNOWN_COMMAND,
      );
    }
  }
}
