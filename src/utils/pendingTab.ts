/** Reserve during the click; later navigation never creates a second popup. */
export function reservePendingTab(){
 const tab=window.open('','_blank');
 if(tab)tab.opener=null;
 return tab;
}
export function navigatePendingTab(tab:Window|null,url:string){
 if(!tab||tab.closed)return false;
 tab.location.href=url;return true;
}
