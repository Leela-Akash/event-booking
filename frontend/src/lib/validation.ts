export interface LoginValues {
  email: string;
  password: string;
}

export interface RegisterValues {
  name: string;
  email: string;
  password: string;
}

/** A message per field that failed, or nothing for a field that is fine. */
export type FieldErrors<Field extends string> = Partial<Record<Field, string>>;

export interface PasswordRule {
  id: 'length' | 'letter' | 'digit' | 'bytes';
  /** Short wording for the checklist next to the field. */
  label: string;
  met: boolean;
}

/**
 * The rules the API applies to the login form, with the API's own wording, so a mistake is
 * caught before a request is sent and reads the same as if the server had caught it.
 * Skeleton: finds nothing wrong.
 */
export function validateLogin(values: LoginValues): FieldErrors<keyof LoginValues> {
  void values;
  return {};
}

/** The rules the API applies to registration, with the API's own wording. Skeleton: finds nothing wrong. */
export function validateRegister(values: RegisterValues): FieldErrors<keyof RegisterValues> {
  void values;
  return {};
}

/** The password rules one by one, for a live checklist. Skeleton: no rules. */
export function passwordRules(password: string): PasswordRule[] {
  void password;
  return [];
}
