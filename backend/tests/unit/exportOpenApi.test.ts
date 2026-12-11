import { buildOpenApiDocument } from '../../src/openapi/buildOpenApiDocument';
import { renderOpenApiJson } from '../../src/openapi/exportOpenApi';

describe('renderOpenApiJson', () => {
  it('is the generated document as JSON, so the frontend types come from the real spec', () => {
    expect(JSON.parse(renderOpenApiJson())).toEqual(JSON.parse(JSON.stringify(buildOpenApiDocument())));
  });

  it('gives the same bytes every time, so CI can detect a real change', () => {
    expect(renderOpenApiJson()).toBe(renderOpenApiJson());
  });

  it('ends with a newline and is indented, so the output reads well in a diff', () => {
    const text = renderOpenApiJson();

    expect(text.endsWith('}\n')).toBe(true);
    expect(text).toContain('\n  "openapi": "3.0.3"');
  });
});
