/**
 * Serverless Fonts
 *
 * Vercel's runtime has no system fonts, so Sharp would render the text in wallet
 * images as blank boxes. Point fontconfig at the bundled fonts instead.
 * Imported only by the Vercel entry point, and must load before any image is rendered.
 */
import { fileURLToPath } from 'node:url';

process.env.FONTCONFIG_FILE ||= fileURLToPath(new URL('../assets/fonts/fonts.conf', import.meta.url));
