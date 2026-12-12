import { ApiError } from '../services/apiError';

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

const UNKNOWN_FAILURE = 'Something went wrong. Please try again.';

/**
 * Turns whatever a submit threw into what the form should show: the API's own messages, put
 * next to the field they are about when the API says which field that is.
 */
export function formErrorsFrom<Field extends string>(
  error: unknown,
  options: Options<Field>,
): FormErrors<Field> {
  if (!(error instanceof ApiError)) return { form: UNKNOWN_FAILURE, fields: {} };

  const fields: Partial<Record<Field, string>> = {};

  // Only a code the map really lists: "constructor" and "toString" are on every object.
  const codeToField = options.codeToField ?? {};
  const ownField = Object.hasOwn(codeToField, error.code) ? codeToField[error.code] : undefined;
  if (ownField !== undefined) {
    fields[ownField] = error.message;
    return { form: null, fields };
  }

  // The API lists a field's messages in the order it checks the rules; the first is the one to fix.
  let somethingUnplaced = false;
  for (const detail of error.details ?? []) {
    const field = options.fields.find((candidate) => candidate === detail.field);
    if (field === undefined) somethingUnplaced = true;
    else if (fields[field] === undefined) fields[field] = detail.message;
  }
  const placedAll = Object.keys(fields).length > 0 && !somethingUnplaced;
  return { form: placedAll ? null : error.message, fields };
}
