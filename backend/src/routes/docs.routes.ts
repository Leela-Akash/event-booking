import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import type { OpenApiDocument } from '../openapi/buildOpenApiDocument';

/**
 * /api/docs: Swagger UI and the OpenAPI document. Public, because the point is that a reviewer
 * can read it and then paste a token into Authorize. Everything is served from this origin
 * (Swagger UI's own files come from the swagger-ui-dist package, not a CDN), so the app's
 * strict Content-Security-Policy applies unchanged.
 */
export function createDocsRouter(document: OpenApiDocument): Router {
  const router = Router();
  const options = {
    customSiteTitle: 'Event Ticket Booking API',
    swaggerOptions: { persistAuthorization: true },
  };

  router.get('/openapi.json', (_req, res) => {
    res.json(document);
  });

  // The page links to its scripts and styles relatively ("./swagger-ui.css"), which only
  // resolves under /api/docs/ with the trailing slash.
  router.get('/', (req, res, next) => {
    if (req.originalUrl.split('?')[0]?.endsWith('/')) {
      next();
      return;
    }
    res.redirect(302, '/api/docs/');
  });

  router.use(swaggerUi.serveFiles(document, options));
  router.get('/', swaggerUi.setup(document, options));
  return router;
}
