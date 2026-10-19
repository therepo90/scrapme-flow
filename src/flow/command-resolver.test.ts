import 'reflect-metadata';
import assert from 'node:assert/strict';
import { Container, inject, injectable } from 'inversify';
import { describe, it } from 'node:test';
import { TYPES } from '../di/types.ts';
import { CommandRegistry } from './command-registry.ts';
import { CommandResolver } from './command-resolver.ts';
import { Commands } from './flow.ts';
import type { Command } from './flow.models.ts';

const GREETING = Symbol.for('test.Greeting');

@injectable()
class GreetCommand implements Command<{ name: string }, string> {
  public constructor(@inject(GREETING) private readonly greeting: string) {}

  public async execute(input: { name: string }): Promise<string> {
    return `${this.greeting}, ${input.name}`;
  }
}

@injectable()
class NotACommand {}

function resolver(registry: CommandRegistry): CommandResolver {
  const container = new Container({ autobind: true });
  container.bind(GREETING).toConstantValue('Hello');
  container.bind(TYPES.Container).toConstantValue(container);
  return new CommandResolver(container, registry);
}

describe('CommandResolver', () => {
  describe('resolve', () => {
    it('creates registered classes through the container, with their injections', async () => {
      const command = resolver(new CommandRegistry().register('Greet', GreetCommand)).resolve('Greet');

      assert.equal(await command.execute({ name: 'Ada' }, undefined as never), 'Hello, Ada');
    });

    it('returns registered instances as they are', () => {
      const one = Commands.from('one', () => 1);

      assert.equal(resolver(new CommandRegistry().register('One', one)).resolve('One'), one);
    });

    it('refuses a class without execute()', () => {
      const registry = new CommandRegistry().register('Bad', NotACommand as never);

      assert.throws(() => resolver(registry).resolve('Bad'), /has no execute method/);
    });
  });
});
