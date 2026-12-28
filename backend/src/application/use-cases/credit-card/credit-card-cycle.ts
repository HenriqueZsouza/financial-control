import { periodOf, type Period } from '../../../domain/shared/period.js';
import { addMonthsClamped } from '../../../domain/transaction/transaction.js';
import type { OpenCreditCardDateRange } from '../../ports/outbound/transaction-repository.js';

export interface LatestInvoice {
  dueDate: Date;
  closedAt: Date;
}

export function openCreditCardPeriod(now: Date, latestInvoice: LatestInvoice | null): Period {
  return latestInvoice
    ? periodAfter(latestInvoice.dueDate)
    : periodOf(now.getUTCMonth() + 1, now.getUTCFullYear());
}

/**
 * Calcula a janela de datas dos lançamentos de cartão em aberto (`payableId: null`)
 * pertencentes à fatura do período `selected`.
 * Retorna `null` para meses anteriores à fatura em aberto atual.
 */
export function openCreditCardRangeForPeriod(
  now: Date,
  latestInvoice: LatestInvoice | null,
  selected: Period,
): OpenCreditCardDateRange | null {
  const openPeriod = openCreditCardPeriod(now, latestInvoice);
  const offset = (selected.year - openPeriod.year) * 12 + (selected.month - openPeriod.month);
  if (offset < 0) return null;

  if (!latestInvoice) {
    return offset === 0
      ? { lt: openPeriod.end }
      : { gte: selected.start, lt: selected.end };
  }

  const cycleEnd = (index: number) => maxDate(now, addMonthsClamped(latestInvoice.closedAt, index + 1));
  if (offset === 0) {
    return { lte: cycleEnd(0) };
  }
  return { gt: cycleEnd(offset - 1), lte: cycleEnd(offset) };
}

function periodAfter(date: Date): Period {
  const month = date.getUTCMonth() + 1;
  return periodOf(month === 12 ? 1 : month + 1, month === 12 ? date.getUTCFullYear() + 1 : date.getUTCFullYear());
}

function maxDate(a: Date, b: Date): Date {
  return a.getTime() >= b.getTime() ? a : b;
}
