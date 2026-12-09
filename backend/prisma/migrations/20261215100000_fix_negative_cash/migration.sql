-- تصحيح بيانات: قبل 7 ديسمبر، إلغاء فاتورة الفني كان سلّم فلوسها كان بيخصمها منه تاني فرصيده يبقى بالسالب.
-- لكل فني رصيده سالب: نقلّل حركات "إلغاء تحصيل" بقيمة العجز، والمبلغ ده يتسجل مرتجع من خزنة الإدارة على الفاتورة.
DO $$
DECLARE
  t RECORD;
  r RECORD;
  deficit NUMERIC;
  cut NUMERIC;
BEGIN
  FOR t IN
    SELECT "technicianId" AS id,
           -SUM(CASE WHEN type IN ('COLLECT', 'ADVANCE', 'RECEIVE') THEN amount ELSE -amount END) AS deficit
    FROM "CashMovement"
    GROUP BY "technicianId"
    HAVING SUM(CASE WHEN type IN ('COLLECT', 'ADVANCE', 'RECEIVE') THEN amount ELSE -amount END) < 0
  LOOP
    deficit := t.deficit;
    FOR r IN
      SELECT id, amount, "invoiceId" FROM "CashMovement"
      WHERE "technicianId" = t.id AND type = 'REVERSE'
      ORDER BY id DESC
    LOOP
      EXIT WHEN deficit <= 0;
      cut := LEAST(deficit, r.amount);
      IF cut = r.amount THEN
        DELETE FROM "CashMovement" WHERE id = r.id;
      ELSE
        UPDATE "CashMovement" SET amount = amount - cut WHERE id = r.id;
      END IF;
      IF r."invoiceId" IS NOT NULL THEN
        UPDATE "Invoice"
        SET "refundedAmount" = "refundedAmount" + cut,
            notes = concat_ws(E'\n', notes, 'تصحيح: ' || cut::text || ' ج.م من المرتجع على خزنة الإدارة (الفني كان سلّمهم قبل الإلغاء)')
        WHERE id = r."invoiceId";
      END IF;
      deficit := deficit - cut;
    END LOOP;
  END LOOP;
END $$;
