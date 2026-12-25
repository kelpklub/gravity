import type { Body } from '../engine/types.ts';
export type Camera = { x: number; y: number; zoom: number };

export function cameraForWorld(bodies: Body[], width: number, height: number, rightInset = 350, prediction: {x:number;y:number}[] = [], topInset = 90, bottomInset = 90): Camera {
  if (!bodies.length) return { x: 0, y: 0, zoom: 1 };
  const bodyMinX=Math.min(...bodies.map(b=>b.pos.x-b.radius)),bodyMaxX=Math.max(...bodies.map(b=>b.pos.x+b.radius));
  const bodyMinY=Math.min(...bodies.map(b=>b.pos.y-b.radius)),bodyMaxY=Math.max(...bodies.map(b=>b.pos.y+b.radius));
  const bodyCenterX=(bodyMinX+bodyMaxX)/2,bodyCenterY=(bodyMinY+bodyMaxY)/2,bodySpan=Math.max(bodyMaxX-bodyMinX,bodyMaxY-bodyMinY,1),predictionCap=bodySpan*1.5;
  const pathMinX=prediction.length?Math.min(...prediction.map(p=>p.x)):bodyMinX,pathMaxX=prediction.length?Math.max(...prediction.map(p=>p.x)):bodyMaxX;
  const pathMinY=prediction.length?Math.min(...prediction.map(p=>p.y)):bodyMinY,pathMaxY=prediction.length?Math.max(...prediction.map(p=>p.y)):bodyMaxY;
  const minX=Math.min(bodyMinX,Math.max(pathMinX,bodyCenterX-predictionCap)),maxX=Math.max(bodyMaxX,Math.min(pathMaxX,bodyCenterX+predictionCap));
  const minY=Math.min(bodyMinY,Math.max(pathMinY,bodyCenterY-predictionCap)),maxY=Math.max(bodyMaxY,Math.min(pathMaxY,bodyCenterY+predictionCap));
  const cx=(minX+maxX)/2,cy=(minY+maxY)/2,spanX=Math.max(maxX-minX,1),spanY=Math.max(maxY-minY,1);
  const usableW=Math.max(240,width-96-rightInset),usableH=Math.max(240,height-topInset-bottomInset),plotCenterY=topInset+usableH/2;
  const zoom=Math.min(20,Math.max(.001,Math.min(usableW*.82/spanX,usableH*.82/spanY)));
  return {x:cx+(width/2-(48+usableW/2))/zoom,y:cy+(height/2-plotCenterY)/zoom,zoom};
}
