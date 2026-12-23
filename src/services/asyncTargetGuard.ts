/** Tracks asynchronous work for one rendered account/resume target. */
export function createAsyncTargetGuard(){
 let target='',epoch=0;
 return {setTarget(value:string){if(value!==target){target=value;epoch++;}},capture(){return epoch;},isCurrent(stamp:number){return stamp===epoch;},cancel(){epoch++;}};
}
