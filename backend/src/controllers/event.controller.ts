import type { RequestHandler } from 'express';
import type { ListQuery, SearchQuery } from '../schemas/event.schemas';
import type { EventService } from '../services/EventService';
import type { Event } from '../types/event';
import type { Paginated } from '../types/pagination';

export interface EventController {
  create: RequestHandler;
  update: RequestHandler;
  remove: RequestHandler;
  addSeats: RequestHandler;
  listUpcoming: RequestHandler;
  search: RequestHandler;
  listAll: RequestHandler;
}

function page(result: Paginated<Event>) {
  return { data: result.items, pagination: result.pagination };
}

/** Translates HTTP to service calls and back. No business rules, no database access. */
export function createEventController(service: EventService): EventController {
  return {
    create: async (req, res) => {
      res.status(201).json({ data: await service.create(req.body) });
    },

    update: async (req, res) => {
      res.status(200).json({ data: await service.update(String(req.params.id), req.body) });
    },

    remove: async (req, res) => {
      await service.delete(String(req.params.id));
      res.status(204).end();
    },

    addSeats: async (req, res) => {
      res.status(200).json({ data: await service.addSeats(String(req.params.id), req.body) });
    },

    // validateQuery has replaced req.query with the parsed, typed result.
    listUpcoming: async (req, res) => {
      res.json(page(await service.listUpcoming(req.query as unknown as ListQuery)));
    },

    search: async (req, res) => {
      res.json(page(await service.search(req.query as unknown as SearchQuery)));
    },

    listAll: async (req, res) => {
      res.json(page(await service.listAll(req.query as unknown as ListQuery)));
    },
  };
}
