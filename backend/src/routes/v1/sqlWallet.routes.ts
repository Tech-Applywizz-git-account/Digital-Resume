import {Router} from 'express';import {asyncHandler} from '../../middleware/asyncHandler.js';import {readAuthCookie,type AuthHttpOptions} from '../../middleware/customSession.js';import type {SqlWalletProfileService} from '../../services/wallet/sqlWalletProfile.service.js';import {walletService} from '../../services/wallet/wallet.service.js';
export function createSqlWalletRouter(service:()=>SqlWalletProfileService,options:AuthHttpOptions){const router=Router();router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 for(const kind of ['status','card','banner.png','google-wallet','apple-wallet-pass']as const)router.get(`/:castId/${kind}`,asyncHandler(async(req,res)=>{
  const id=String(req.params.castId);const metadata=await service().load(id,readAuthCookie(req,options.secureCookies)||undefined);
  if(kind==='status'){res.json({success:true,data:metadata.status});return;}
  if(kind==='google-wallet'){res.json({success:true,data:{saveUrl:await walletService.generateGoogleSaveUrl(id,undefined,metadata.data)}});return;}
  if(kind==='apple-wallet-pass'){res.type('application/vnd.apple.pkpass').attachment(`career-identity-${id}.pkpass`).send(await walletService.generatePass(id,undefined,metadata.data));return;}
  const bytes=kind==='card'?(await walletService.generateVisualCard(id,undefined,metadata.data)).buffer:await walletService.generateGoogleBanner(id,undefined,metadata.data);res.type('image/png').send(bytes);
 }));return router;
}
