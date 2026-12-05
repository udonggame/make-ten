import { getStore } from '@netlify/blobs';
import { createDirectionHandler } from '../lib/direction-leaderboard.mjs';
export default createDirectionHandler(() => getStore({ name: 'direction-reaction-v1', consistency: 'strong' }));
export const config = { path: '/api/direction-leaderboard' };
