import {isIP,BlockList} from 'node:net';
const privateAddresses=new BlockList();
for(const [network,prefix]of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.168.0.0',16],['192.0.0.0',24],['192.0.2.0',24],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]]as const)privateAddresses.addSubnet(network,prefix,'ipv4');
for(const [network,prefix]of [['::',128],['::1',128],['fc00::',7],['fe80::',10],['ff00::',8],['2001:db8::',32]]as const)privateAddresses.addSubnet(network,prefix,'ipv6');
/** Same fallback providers as the edge source, using only the server's trusted req.ip. */
export function createTrackingCountryLookup(transport:typeof fetch=fetch){
 const cache=new Map<string,{value:string;until:number}>();
 return async(ip:string)=>{
  const clean=ip.replace(/^::ffff:/i,'');if(['127.0.0.1','::1'].includes(clean))return 'Local (Dev)';
  const family=isIP(clean);if(!family||privateAddresses.check(clean,family===4?'ipv4':'ipv6'))return 'Unknown';
  const saved=cache.get(clean);if(saved&&saved.until>Date.now())return saved.value;
  let country='Unknown';for(const base of ['https://ip-api.com/json/','https://ipapi.co/','https://freeipapi.com/api/json/']){
   try{const response=await transport(`${base}${encodeURIComponent(clean)}${base.includes('ipapi.co')?'/json/':''}`,{signal:AbortSignal.timeout(4000)});if(!response.ok)continue;
    const data=await response.json() as {country?:unknown;country_name?:unknown;countryName?:unknown};const found=data.country||data.country_name||data.countryName;
    if(typeof found!=='string'||found.length>100||!found.trim()||['UNKNOWN','RESERVED'].includes(found.toUpperCase()))continue;
    country=found.trim().toUpperCase();if(/^[A-Z]{2}$/.test(country)){try{country=new Intl.DisplayNames(['en'],{type:'region'}).of(country)?.toUpperCase()??country;}catch{/* Retain valid ISO code. */}}break;
   }catch{/* Provider failure is nonfatal; try next. */}
  }
  if(cache.size>=1000)cache.delete(cache.keys().next().value!);cache.set(clean,{value:country,until:Date.now()+(country==='Unknown'?60000:3600000)});return country;
 };
}
