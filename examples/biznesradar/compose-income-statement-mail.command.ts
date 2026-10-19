import { inject, injectable, type Command, type CommandContext, type SendMailInput } from '../../src/index.js';
import type { ComposeIncomeStatementMailInput } from './biznesradar.models.js';
import { BIZNESRADAR_TYPES } from './biznesradar.types.js';
import type { IncomeStatementMail } from './income-statement.mail.js';

/** Step "message": the report + where it was stored → the e-mail (input of the SendMail step). */
@injectable()
export class ComposeIncomeStatementMailCommand implements Command<ComposeIncomeStatementMailInput, SendMailInput> {
  public constructor(@inject(BIZNESRADAR_TYPES.IncomeStatementMail) private readonly mail: IncomeStatementMail) {}

  public async execute(input: ComposeIncomeStatementMailInput, ctx: CommandContext): Promise<SendMailInput> {
    const message = this.mail.compose(input.report, input.saved);
    ctx.logger.debug('mail composed', { subject: message.subject });
    return message;
  }
}
