import {storageService} from '../storage/storage.service.js';
export const requireSourceUrl=(url:string)=>storageService.requireSourceUrl(url);
export const assetUrl=(path:string)=>storageService.assetUrl(path);
export function sourceUrl(path:string,bucket:string){return storageService.resolvePublicUrl(path,bucket)??'';}
