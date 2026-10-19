import type { CommandMap, Container } from '../../src/index.js';
import { BIZNESRADAR_COMMAND } from './biznesradar.models.js';
import { BIZNESRADAR_TYPES } from './biznesradar.types.js';
import { ComposeIncomeStatementMailCommand } from './compose-income-statement-mail.command.js';
import { IncomeStatementMail } from './income-statement.mail.js';
import { IncomeStatementParser } from './income-statement.parser.js';
import { ParseIncomeStatementCommand } from './parse-income-statement.command.js';

/**
 * Everything the example adds to scrapme: its flow file, its commands (by the names the XML uses) and the
 * services they inject.
 *   Scrapme.create({ commands: BiznesradarModule.COMMANDS, configure: BiznesradarModule.register })
 */
export class BiznesradarModule {
  /** Next to this file in src and in dist (the build copies *.flow.xml). */
  public static readonly FLOW_FILE = new URL('./biznesradar.flow.xml', import.meta.url);

  public static readonly COMMANDS: CommandMap = {
    [BIZNESRADAR_COMMAND.PARSE_INCOME_STATEMENT]: ParseIncomeStatementCommand,
    [BIZNESRADAR_COMMAND.COMPOSE_INCOME_STATEMENT_MAIL]: ComposeIncomeStatementMailCommand,
  };

  public static register(container: Container): void {
    container.bind(BIZNESRADAR_TYPES.IncomeStatementParser).to(IncomeStatementParser);
    container.bind(BIZNESRADAR_TYPES.IncomeStatementMail).to(IncomeStatementMail);
  }
}
