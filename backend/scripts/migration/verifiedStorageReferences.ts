import {rewriteStorageReference} from './storageReferences.js';

export const sourceHost = 'qzzbvgdcnkmjargleluy.supabase.co';
export const assetBase = 'https://digital-resume-5d10.onrender.com/api/v1/assets';

export function planStorageValue(value: unknown, verified: ReadonlySet<string>) {
    const issues: string[] = [];
    let changed = 0;
    function visit(item: unknown): unknown {
        if (typeof item === 'string') {
            if (!/\.supabase\.co\/storage\/v1\//i.test(item)) return item;
            if (item !== item.trim() || /[\s<>"\\]/.test(item)) {
                issues.push('external_or_embedded_reference');
                return item;
            }
            const result = rewriteStorageReference(item, [sourceHost], assetBase);
            if (!result.changed) {
                issues.push(result.review ?? 'external_or_embedded_reference');
                return item;
            }
            const key = new URL(result.value).pathname.slice(new URL(assetBase).pathname.length + 1)
                .split('/').map(decodeURIComponent).join('/');
            if (!verified.has(key)) {
                issues.push('destination_not_verified');
                return item;
            }
            changed++;
            return result.value;
        }
        if (Array.isArray(item)) return item.map(visit);
        if (item && typeof item === 'object') {
            return Object.fromEntries(Object.entries(item).map(([key, child]) => [key, visit(child)]));
        }
        return item;
    }
    return {value: visit(value), changed, issues};
}
