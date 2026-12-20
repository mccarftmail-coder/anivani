export const ADMIN_EMAIL = 'mccarftmail@gmail.com';

export function isAuthorizedAdmin(
  email: string | null | undefined,
  emailVerified: boolean | null | undefined
): boolean {
  if (!email || !emailVerified) return false;
  return email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
}
