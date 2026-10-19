import 'reflect-metadata';
import assert from 'node:assert/strict';
import { Container, inject, injectable } from 'inversify';
import { describe, it } from 'node:test';
import { CommandResolver } from './command-resolver.ts';
import { FunctionCommand } from './flow.ts';
import type { Command } from './flow.models.ts';

@injectable()
class Greeting {
  public readonly text: string = 'Hello';
}

@injectable()
class GreetCommand implements Command<{ name: string }, string> {
  public constructor(@inject(Greeting) private readonly greeting: Greeting) {}

  public async execute(input: { name: string }): Promise<string> {
    return `${this.greeting.text}, ${input.name}`;
  }
}

describe('CommandResolver', () => {
  describe('resolve', () => {
    it('creates command classes through the container, with their injections (no bindings needed)', async () => {
      const command = new CommandResolver(new Container({ autobind: true })).resolve(GreetCommand);

      assert.equal(await command.execute({ name: 'Ada' }, undefined as never), 'Hello, Ada');
    });

    it('gets the services of the parent (app) container', async () => {
      const app = new Container();
      app.bind(Greeting).toConstantValue({ text: 'Cześć' });

      const command = new CommandResolver(new Container({ autobind: true, parent: app })).resolve(GreetCommand);

      assert.equal(await command.execute({ name: 'Ada' }, undefined as never), 'Cześć, Ada');
    });

    it('returns command instances as they are', () => {
      const one = new FunctionCommand('one', () => 1);

      assert.equal(new CommandResolver(new Container()).resolve(one), one);
    });
  });
});
