/** الحقول الآمنة للمستخدم (بدون كلمة السر) */
export const publicUserSelect = {
  id: true,
  role: true,
  name: true,
  email: true,
  phone: true,
  address: true,
  companyName: true,
  trackLocation: true,
  active: true,
  deletedAt: true,
  mustChangePassword: true,
  googleEmail: true,
  createdAt: true,
} as const;

export const briefUserSelect = { id: true, name: true, phone: true, email: true } as const;
