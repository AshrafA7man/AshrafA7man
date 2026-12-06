/** الحقول الآمنة للمستخدم (بدون كلمة السر) */
export const publicUserSelect = {
  id: true,
  role: true,
  name: true,
  email: true,
  phone: true,
  address: true,
  companyName: true,
  customerType: true,
  customerTypeOther: true,
  trackLocation: true,
  active: true,
  mustChangePassword: true,
  createdAt: true,
} as const;

export const briefUserSelect = { id: true, name: true, phone: true, email: true } as const;
