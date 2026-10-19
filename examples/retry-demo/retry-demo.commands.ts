import { inject, injectable, PermanentError, sleep, type Command, type CommandContext } from '../../src/index.js';
import type { DownstreamInput, Enriched, Quote, SummaryInput } from './retry-demo.models.js';

export const CLOCK = Symbol.for('retry-demo.Clock');

/** A tiny service, injected into a command. */
@injectable()
export class Clock {
  public now(): string {
    return new Date().toISOString();
  }
}

/** Fails on the first two attempts (like a flaky API), then answers. */
@injectable()
export class FlakyQuoteCommand implements Command<{ symbol: string }, Quote> {
  public static readonly FAILING_ATTEMPTS = 2;
  public static readonly PRICE = 123.45;
  public readonly options = { retries: 3, retryDelayMs: 200 };

  public constructor(@inject(CLOCK) private readonly clock: Clock) {}

  public async execute(input: { symbol: string }, ctx: CommandContext): Promise<Quote> {
    if (ctx.attempt <= FlakyQuoteCommand.FAILING_ATTEMPTS) throw new Error(`quote service busy (attempt ${ctx.attempt})`);
    return { symbol: input.symbol, price: FlakyQuoteCommand.PRICE, at: this.clock.now() };
  }
}

/** Hangs on the first attempt (longer than its timeout), is fast afterwards. Honours ctx.signal. */
@injectable()
export class SlowEnrichCommand implements Command<{ quote: Quote }, Enriched> {
  public static readonly HANG_MS = 5_000;
  public static readonly FAST_MS = 10;
  public static readonly VAT = 1.23;
  public readonly options = { timeoutMs: 300, retries: 2, retryDelayMs: 100 };

  public async execute(input: { quote: Quote }, ctx: CommandContext): Promise<Enriched> {
    await sleep(ctx.attempt === 1 ? SlowEnrichCommand.HANG_MS : SlowEnrichCommand.FAST_MS, ctx.signal);
    return { priceWithTax: Math.round(input.quote.price * SlowEnrichCommand.VAT * 100) / 100 };
  }
}

/** Plain logic, no dependencies. */
@injectable()
export class SummaryCommand implements Command<SummaryInput, string> {
  public async execute(input: SummaryInput): Promise<string> {
    return `${input.symbol}: ${input.enriched.priceWithTax} PLN`;
  }
}

/** Hands the summary on — or, with fail=true, keeps failing (retryable), so the step finally fails and is reported. */
@injectable()
export class DownstreamCommand implements Command<DownstreamInput, string> {
  public async execute(input: DownstreamInput, ctx: CommandContext): Promise<string> {
    if (typeof input.fail !== 'boolean') throw new PermanentError('DownstreamCommand needs { fail: boolean }');
    if (input.fail) throw new Error(`downstream service is down (attempt ${ctx.attempt})`);
    return `delivered: ${input.summary}`;
  }
}
