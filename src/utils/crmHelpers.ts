import { getOwnerPlan } from '../services/ownerWorkspace';
/**
 * Check if the current user is a CRM user
 */
export const isCRMUser = async (userId: string): Promise<boolean> => {
    {
        const data = await getOwnerPlan();
        if (data.ownerId !== userId)
            throw new Error('Account ownership changed.');
        return data.userInfo.isCRMUser;
    }
};
/**
 * Get CRM user email
 */
export const getCRMUserEmail = async (userId: string): Promise<string | null> => {
    {
        const data = await getOwnerPlan();
        if (data.ownerId !== userId)
            throw new Error('Account ownership changed.');
        return data.userInfo.email;
    }
};
/**
 * Get user type and emails
 */
export const getUserInfo = async (userId: string) => {
    {
        const data = await getOwnerPlan();
        if (data.ownerId !== userId)
            throw new Error('Account ownership changed.');
        return data.userInfo;
    }
};
