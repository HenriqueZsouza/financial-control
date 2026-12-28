import type { GetOpenCreditCardInvoice, OpenCreditCardInvoice } from '../../ports/inbound/credit-card.js';
import type { PayableRepository } from '../../ports/outbound/payable-repository.js';
import type { Clock } from '../../ports/outbound/security.js';
import type { TransactionRepository } from '../../ports/outbound/transaction-repository.js';
import { openCreditCardPeriod, openCreditCardRangeForPeriod } from './credit-card-cycle.js';

export class GetOpenCreditCardInvoiceUseCase implements GetOpenCreditCardInvoice {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly payables: PayableRepository,
    private readonly clock: Clock,
  ) {}

  async execute(userId: number): Promise<OpenCreditCardInvoice> {
    const now = this.clock.now();
    const latestInvoice = await this.payables.findLatestCreditCardInvoice(userId);
    const openPeriod = openCreditCardPeriod(now, latestInvoice);
    const range = openCreditCardRangeForPeriod(now, latestInvoice, openPeriod)!;
    const items = await this.transactions.listOpenCreditCardInRange(userId, range);
    const credit1x = items.filter((item) => item.paymentType === 'CREDIT_1X');
    const installments = items.filter((item) => item.paymentType === 'INSTALLMENT');
    const totalCredit1x = credit1x.reduce((sum, item) => sum + item.amount, 0);
    const totalInstallment = installments.reduce((sum, item) => sum + item.amount, 0);

    return {
      total: totalCredit1x + totalInstallment,
      totalCredit1x,
      totalInstallment,
      credit1xCount: credit1x.length,
      installmentCount: installments.length,
      itemCount: items.length,
    };
  }
}
