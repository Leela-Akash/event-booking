import type { OpenApiGeneratorV3 } from '@asteasolutions/zod-to-openapi';

export type OpenApiDocument = ReturnType<OpenApiGeneratorV3['generateDocument']>;

// SKELETON: a valid but empty document, with no endpoints, schemas or security scheme.
// Replaced in the GREEN commit of the Swagger group.
export function buildOpenApiDocument(): OpenApiDocument {
  return {
    openapi: '3.0.3',
    info: { title: 'Event Ticket Booking API', version: '1.0.0' },
    paths: {},
  };
}
