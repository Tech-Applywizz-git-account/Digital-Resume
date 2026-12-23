import {expect,it,vi} from 'vitest';
import {downloadPdf} from '../src/services/storage/pdfDownload.service.js';
const base='http://localhost:4001/api/v1/assets';
const storage={requireSourceUrl:vi.fn((url:string)=>url),publicDownloadUrl:vi.fn(async()=> 'https://bucket.example/signed')};
it('signs application keys and returns PDF bytes without following redirects',async()=>{
 const transport=vi.fn(async()=>new Response('%PDF-1.7\nTest'));
 expect((await downloadPdf(base+'/resumes/owner/test.pdf',storage,base,transport)).toString()).toContain('%PDF-');
 expect(storage.publicDownloadUrl).toHaveBeenCalledWith('resumes','owner/test.pdf');expect(transport.mock.calls[0][1]).toMatchObject({redirect:'error'});
});
it('reports denied downloads instead of parsing an error document',async()=>{
 await expect(downloadPdf('https://allowed.example/file.pdf',storage,base,async()=>new Response('Denied',{status:403}))).rejects.toMatchObject({statusCode:403});
});
it('rejects invalid and oversized responses',async()=>{
 await expect(downloadPdf('https://allowed.example/file.pdf',storage,base,async()=>new Response('<html>Error</html>'))).rejects.toMatchObject({statusCode:415});
 await expect(downloadPdf('https://allowed.example/file.pdf',storage,base,async()=>new Response('x',{headers:{'content-length':'10485761'}}))).rejects.toMatchObject({statusCode:413});
});
it('does not fetch rejected source URLs',async()=>{
 const transport=vi.fn();await expect(downloadPdf('http://untrusted/',{...storage,requireSourceUrl:()=>{throw Error('denied');}},base,transport)).rejects.toThrow('denied');expect(transport).not.toHaveBeenCalled();
});
