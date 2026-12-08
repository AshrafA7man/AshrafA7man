import { CashMovementType } from '@prisma/client';

/**
 * أثر كل حركة على النقدية اللي مع الفني:
 * تحصيل من عميل وعهدة من الإدارة بيزوّدوا، والتسليم والإلغاء والمصروف بيقلّلوا.
 */
export const CASH_SIGN: Record<CashMovementType, 1 | -1> = {
  COLLECT: 1, ADVANCE: 1, HANDOVER: -1, REVERSE: -1, EXPENSE: -1,
};
