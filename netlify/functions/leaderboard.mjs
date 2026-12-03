import { getStore } from '@netlify/blobs';
import { createHandler } from '../lib/leaderboard.mjs';
export default createHandler(() => getStore({ name: 'make-ten-v1', consistency: 'strong' }));
export const config = { path: '/api/leaderboard' };
