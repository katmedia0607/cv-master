import { Router } from 'express';

export const healthRouter = Router();

healthRouter.get('/', (request, response) => {
  response.json({
    status: 'ok',
    service: 'cv-master',
    scope: 'http-server',
    database: 'not-checked',
  });
});
