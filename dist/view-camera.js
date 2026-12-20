export const CAMERA_VIEWS=['Far','Medium','Close'];
export const nextView=(view)=>(view+1)%CAMERA_VIEWS.length;
export const viewZoom=(view,aspect)=>(aspect>1.25?[1,1.58,2.58]:[1,1.28,1.78])[view]??1;
// Ignore antialiased fringe pixels and show only materially obscured silhouettes.
export const ablationActive=(occluded,total)=>total>=18&&occluded/total>=.28;
export function ablationOpacity(gap){
 return Number.isFinite(gap)&&gap<-.06?Math.min(.72,.56+Math.max(0,-gap-.06)*.35):0;
}
