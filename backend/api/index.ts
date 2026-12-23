/** Vercel Node handler; local development continues to use src/index.ts. */
import {createApp} from '../src/app.js';
export const config={maxDuration:300};
export default createApp();
