import {expect,it} from 'vitest';import {rewriteStorageReference,rewriteStorageJson} from '../scripts/migration/storageReferences';
const hosts=['source.supabase.co'],base='https://api.example.com/api/v1/assets';
it('preserves bucket/key and safely encodes segments while dropping old signature tokens',()=>{
 expect(rewriteStorageReference('https://source.supabase.co/storage/v1/object/sign/recordings/user/video%20one.webm?token=old',hosts,base)).toMatchObject({changed:true,value:base+'/recordings/user/video%20one.webm'});
});
it('leaves other projects/hosts and private submission references unchanged for review',()=>{
 const external='https://other.supabase.co/storage/v1/object/public/resumes/a.pdf';expect(rewriteStorageReference(external,hosts,base)).toEqual({value:external,changed:false});
 expect(rewriteStorageReference('https://source.supabase.co/storage/v1/object/public/career-identity-submissions/private.pdf',hosts,base).review).toBe('private_or_unknown_bucket');
});
it('rewrites nested JSON strings without changing ordinary text',()=>{
 const input={items:['https://source.supabase.co/storage/v1/object/public/resumes/a.pdf'],text:'normal'};expect(rewriteStorageJson(input,hosts,base)).toEqual({items:[base+'/resumes/a.pdf'],text:'normal'});
});
it('rejects encoded traversal and malformed keys',()=>{
 expect(rewriteStorageReference('https://source.supabase.co/storage/v1/object/public/resumes/%252e%252e/file.pdf',hosts,base).value).toContain('%252e');
 expect(rewriteStorageReference('https://source.supabase.co/storage/v1/object/public/resumes/a%2F..%2Fb',hosts,base).review).toBe('invalid_key');
});
