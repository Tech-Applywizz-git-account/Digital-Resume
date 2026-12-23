import { authenticatedFetch } from '../../../services/appAuth';
import { SubscriptionTier } from "../../../types/subscription";
import { apiUrl } from "../../../lib/apiBase";
/**
 * Returns the authenticated customer's effective subscription tier.
 * Returns null when the customer has no product access.
 */
export const getMyTier = async (): Promise<SubscriptionTier | null> => {
    try {
        const session = null;
        const res = await authenticatedFetch(apiUrl('/api/v1/subscription/me'), {
            headers: {},
        });
        if (!res.ok) {
            return null;
        }
        const body = await res.json();
        const tier = body?.data?.tier;
        if (tier === 'digital_resume' || tier === 'career_identity') {
            return tier as SubscriptionTier;
        }
        return null;
    }
    catch {
        return null;
    }
};
export async function getCustomerDashboardPath(): Promise<string> {
    const tier = await getMyTier();
    return tier === 'career_identity' ? '/career-identity-dashboard' : '/dashboard';
}
