import { waitUntil } from '@vercel/functions';
import { sameSite } from '../server/auth.js';
import { add, flush } from '../server/visits.js';

export default {
  fetch(request) {
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    if (!sameSite(request)) return new Response(null, { status: 403 });
    add(request.headers.get('x-vercel-ip-country'));
    waitUntil(flush()); // the visitor never waits for the database
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  },
};
