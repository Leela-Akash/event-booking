import { buildOpenApiDocument } from './buildOpenApiDocument';

/**
 * The OpenAPI document as stable JSON text: two-space indent and a final newline. The same
 * input always gives the same bytes, so the frontend can regenerate its types from this and
 * CI can tell a real API change from noise.
 */
export function renderOpenApiJson(): string {
  return `${JSON.stringify(buildOpenApiDocument(), null, 2)}\n`;
}

/** `npm run openapi:export`: prints the document to standard output. It needs no database. */
if (require.main === module) process.stdout.write(renderOpenApiJson());
