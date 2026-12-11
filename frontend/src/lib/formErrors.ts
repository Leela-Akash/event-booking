export interface FormErrors<Field extends string> {
  /** A message for the whole form, shown above the button, or null. */
  form: string | null;
  /** A message for each field the failure belongs to. */
  fields: Partial<Record<Field, string>>;
}

interface Options<Field extends string> {
  /** The fields this form has. Details about any other field become a message for the form. */
  fields: readonly Field[];
  /** API error codes that belong to one field, such as EMAIL_ALREADY_REGISTERED to "email". */
  codeToField?: Partial<Record<string, Field>>;
}

/**
 * Turns whatever a submit threw into what the form should show: the API's own messages, put
 * next to the field they are about when the API says which field that is.
 * Skeleton: shows nothing.
 */
export function formErrorsFrom<Field extends string>(
  error: unknown,
  options: Options<Field>,
): FormErrors<Field> {
  void error;
  void options;
  return { form: null, fields: {} };
}
