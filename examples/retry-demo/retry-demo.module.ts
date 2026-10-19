import type { CommandMap, Container } from '../../src/index.js';
import { CLOCK, Clock, DownstreamCommand, FlakyQuoteCommand, SlowEnrichCommand, SummaryCommand } from './retry-demo.commands.js';
import { RETRY_DEMO_COMMAND } from './retry-demo.models.js';

/** The demo's flow file, commands and services. */
export class RetryDemoModule {
  public static readonly FLOW_FILE = new URL('./retry-demo.flow.xml', import.meta.url);

  public static readonly COMMANDS: CommandMap = {
    [RETRY_DEMO_COMMAND.FLAKY_QUOTE]: FlakyQuoteCommand,
    [RETRY_DEMO_COMMAND.SLOW_ENRICH]: SlowEnrichCommand,
    [RETRY_DEMO_COMMAND.SUMMARY]: SummaryCommand,
    [RETRY_DEMO_COMMAND.DOWNSTREAM]: DownstreamCommand,
  };

  public static register(container: Container): void {
    container.bind(CLOCK).to(Clock);
  }
}
