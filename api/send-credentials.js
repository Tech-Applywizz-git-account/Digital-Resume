/** Retired signup mail endpoint. Active account mail is server-side Graph. */
export default function handler(_req,res){res.setHeader('Cache-Control','no-store');return res.status(410).json({error:{code:'LEGACY_AUTH_ENDPOINT_RETIRED',message:'Account access is managed by your administrator.'}});}
