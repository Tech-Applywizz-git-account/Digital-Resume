/** Retired provider entry point. Reference preserved in legacy-reference. */
export default function handler(_req,res){res.setHeader('Cache-Control','no-store');return res.status(410).json({error:{code:'LEGACY_AUTH_ENDPOINT_RETIRED',message:'Use the application Node backend.'}});}
