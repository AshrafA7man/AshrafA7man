import { CashMovementType } from '@prisma/client';

/**
 * أثر كل حركة على النقدية اللي مع الفني:
 * تحصيل من عميل وعهدة من الإدارة واستلام مدير الفنيين من فني بيزوّدوا،
 * والتسليم والإلغاء والمصروف وصرف العهدة لفني بيقلّلوا.
 */
export const CASH_SIGN: Record<CashMovementType, 1 | -1> = {
  COLLECT: 1, ADVANCE: 1, RECEIVE: 1, HANDOVER: -1, REVERSE: -1, EXPENSE: -1, GIVE: -1,
};
