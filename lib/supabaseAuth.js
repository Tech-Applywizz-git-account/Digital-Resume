/** Retired legacy authority; active backend uses opaque cookie sessions. */
export async function requireAuth(_req,res){res.status(410).json({error:{code:'LEGACY_AUTH_ENDPOINT_RETIRED',message:'Use the application Node backend.'}});return null;}
export function setCors(res,methods='GET, POST, OPTIONS'){res.setHeader('Access-Control-Allow-Methods',methods);}
