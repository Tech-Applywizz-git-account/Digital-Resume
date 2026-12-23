/**
 * Vercel entry point. Serves every route through the same Express app that
 * src/index.ts runs elsewhere. dist/ is produced by `npm run build`.
 */
import '../dist/config/serverlessFonts.js';
import { createApp } from '../dist/app.js';

export default createApp();
