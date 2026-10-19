import { inject, injectable, type Container } from 'inversify';
import { TYPES } from '../di/types.js';
import type { Command, CommandRef } from './flow.models.js';

/**
 * Turns a step's command into an instance: classes come from scrapme's container (autobind; its parent is your
 * app's container, so a command's `@inject(...)` gets your services), instances are used as they are.
 */
@injectable()
export class CommandResolver {
  public constructor(@inject(TYPES.Container) private readonly container: Container) {}

  public resolve(ref: CommandRef): Command {
    if (typeof ref !== 'function') return ref;
    const command = this.container.get<Command>(ref as unknown as new () => Command);
    if (!command || typeof command.execute !== 'function') throw new TypeError(`${ref.name} has no execute method`);
    return command;
  }
}
