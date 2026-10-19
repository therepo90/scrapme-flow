import { inject, injectable, type Container } from 'inversify';
import { TYPES } from '../di/types.js';
import type { CommandRegistry } from './command-registry.js';
import type { Command } from './flow.models.js';

/**
 * Turns a command name from the flow into an instance: registered classes come from the DI container (autobind,
 * so any `@injectable()` command gets its constructor dependencies without a binding), instances are used as is.
 */
@injectable()
export class CommandResolver {
  public constructor(
    @inject(TYPES.Container) private readonly container: Container,
    @inject(TYPES.CommandRegistry) private readonly registry: CommandRegistry,
  ) {}

  public resolve(name: string): Command {
    const ref = this.registry.get(name);
    if (typeof ref !== 'function') return ref;
    const command = this.container.get<Command>(ref as unknown as new () => Command);
    if (!command || typeof command.execute !== 'function') throw new TypeError(`${ref.name} (command "${name}") has no execute method`);
    return command;
  }
}
