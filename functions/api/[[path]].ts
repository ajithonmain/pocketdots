import { handleApi, type Env } from '../../server/api';

// Scoped to /api so that static files never use the Functions quota.
export const onRequest = ({ request, env }: { request: Request; env: Env }): Promise<Response> =>
  handleApi(request, env);
