import {Router} from 'express';
import {asyncHandler} from '../../middleware/asyncHandler.js';
type Storage={publicDownloadUrl(bucket:string,path:string,head?:boolean):Promise<string>};
/** Intentionally public buckets only; private CI files use the existing publication/owner routes. */
export function createAssetRouter(storage:()=>Storage){
 const router=Router();router.get('/:bucket/*',asyncHandler(async(req,res)=>{
  res.set({'Cache-Control':'no-store','Cross-Origin-Resource-Policy':'cross-origin'});const signed=await storage().publicDownloadUrl(String(req.params.bucket),String(req.params[0]),req.method==='HEAD');res.redirect(302,signed);
 }));return router;
}
