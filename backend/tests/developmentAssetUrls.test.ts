import {it,expect,vi} from 'vitest';
import {developmentAssetUrl,developmentAssetValues} from '../src/services/storage/developmentAssetUrls.js';
import {S3StorageService} from '../src/services/storage/s3Storage.service.js';
import {downloadPdf} from '../src/services/storage/pdfDownload.service.js';
const source='https://digital-resume-5d10.onrender.com/api/v1/assets',target='http://localhost:4001/api/v1/assets';
it('maps public asset URLs in nested responses without changing source data or unrelated URLs',()=>{
 const data={video:source+'/recordings/owner/intro.webm',nested:[{resume:source+'/CRM_users_resumes/owner/cv%20one.pdf'}],external:'https://crm.example/cv.pdf'};
 const mapped=developmentAssetValues(data,source,target);
 expect(mapped).toEqual({video:target+'/recordings/owner/intro.webm',nested:[{resume:target+'/CRM_users_resumes/owner/cv%20one.pdf'}],external:data.external});expect(data.video).toContain('onrender.com');
});
it('keeps private, signed, unexpected-host and malformed references outside the local alias',()=>{
 for(const url of [source+'/career-identity-submissions/private.pdf',source+'/resumes/owner/cv.pdf?signature=secret',source.replace('onrender.com','onrender.com.evil.test')+'/resumes/a.pdf',source+'/resumes/%2Fprivate.pdf',source+'/resumes/%E0%A4%A',source+'/unknown/a.pdf'])expect(developmentAssetUrl(url,source,target)).toBe(url);
 expect(developmentAssetUrl(source+'/resumes/a.pdf','',target)).toBe(source+'/resumes/a.pdf');
});
it('downloads a canonical production PDF directly from signed AWS storage during local testing',async()=>{
 const storage=new S3StorageService({region:'us-east-2',bucket:'digitalresume-s3',assetBaseUrl:target,developmentSourceBaseUrl:source,credentials:{accessKeyId:'fake',secretAccessKey:'fake'}});
 try{const transport=vi.fn().mockResolvedValue(new Response('%PDF-1.7\nSynthetic'));expect((await downloadPdf(source+'/resumes/owner/cv.pdf',storage,target,transport)).subarray(0,5).toString()).toBe('%PDF-');expect(new URL(transport.mock.calls[0][0]).hostname).toBe('digitalresume-s3.s3.us-east-2.amazonaws.com');expect(storage.resolvePublicUrl(source+'/recordings/owner/intro.webm','recordings')).toBe(target+'/recordings/owner/intro.webm');expect(()=>storage.requireSourceUrl(source+'/career-identity-submissions/private.pdf')).toThrow();}finally{storage.close();}
});
