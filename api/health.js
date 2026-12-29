import { connected, query } from '../server/db.js';

export default {
  async fetch() {
    let database = 'not connected', status = 200;
    if (connected()) { try { await query('read', 'SELECT 1'); database = 'up'; } catch { database = 'down'; status = 503; } }
    // Kept for 20 seconds at the edge: checking health can never become the thing that breaks it.
    return Response.json({ site: 'up', database }, { status, headers: { 'cache-control': status === 200 ? 'public, max-age=0, s-maxage=20' : 'no-store' } });
  },
};
