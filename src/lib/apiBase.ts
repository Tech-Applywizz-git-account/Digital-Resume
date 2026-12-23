/** Production uses Vercel same-origin API forwarding for host-only session cookies.
 * Development may use an explicit API origin or the Vite proxy.
 */
const raw = import.meta.env.PROD ? '' : (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';

export const API_BASE_URL = raw.replace(/\/$/, '');

/** Build an absolute or relative API path, e.g. apiUrl('/api/v1/subscription/me') */
export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}
