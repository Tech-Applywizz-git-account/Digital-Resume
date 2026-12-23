import {expect,it} from 'vitest';
import {planStorageValue,assetBase,sourceHost} from '../scripts/migration/verifiedStorageReferences';
it('rewrites only verified keys and identifies unresolved nested references',()=>{
 const source=`https://${sourceHost}/storage/v1/object/public/`;
 const input={files:[source+'resumes/a.pdf',source+'recordings/missing.webm','https://other.supabase.co/storage/v1/object/public/resumes/b.pdf']};
 const plan=planStorageValue(input,new Set(['resumes/a.pdf']));
 expect(plan.value).toEqual({files:[assetBase+'/resumes/a.pdf',...input.files.slice(1)]});expect(plan.changed).toBe(1);expect(plan.issues).toEqual(['destination_not_verified','external_or_embedded_reference']);
});
