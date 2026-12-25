import type { Body, World } from '../engine/types';
const body=(id:string,name:string,mass:number,radius:number,color:string,x:number,y:number,vx=0,vy=0,parent?:string):Body=>({id,name,mass,radius,color,pos:{x,y},vel:{x:vx,y:vy},parent,trail:[]});
const world=(bodies:Body[],G=.8,dt=.5):World=>({bodies,time:0,dt,G,softening:1,collisions:true});
export const presets:Record<string,()=>World>={
 'Lunar transfer':()=>{const a=91*Math.PI/180,r=96,v=Math.sqrt(.8*82/r);return world([body('earth','Earth',81,7,'#7dbaff',0,0),body('moon','Moon',1,2.2,'#d8dce8',r*Math.cos(a),r*Math.sin(a),-v*Math.sin(a),v*Math.cos(a),'earth'),body('probe','Pioneer',.02,1.15,'#7ce5b1',20,0,0,Math.sqrt(.8*82*(2/20-1/58)),'earth')])},
 'Classic Sun–Earth–Moon':()=>world([body('sun','Sun',27000000,20,'#ffbd70',0,0,0,0),body('earth','Earth',81,7,'#7dbaff',40000,0,0,23.24,'sun'),body('moon','Moon',1,4,'#d8dce8',40050,0,0,24.37,'earth')]),
 'Binary stars':()=>world([body('a','Sirius A',1000,6,'#7dbaff',-40,0,0,-1.5),body('b','Sirius B',700,5,'#ffbd70',57.14,0,0,2.14)]),
 'Figure eight':()=>world([body('a','Alpha',1,2,'#7ce5b1',-.970004,-.243088,.466204,.432366),body('b','Beta',1,2,'#7dbaff',.970004,.243088,.466204,.432366),body('c','Gamma',1,2,'#ffb86b',0,0,-.932407,-.864731)] ,1,.02),
 'Earth orbit':()=>world([body('earth','Earth',1000,8,'#7dbaff',0,0),body('probe','Odyssey',.1,1.5,'#7ce5b1',100,0,0,Math.sqrt(8), 'earth')]),
 'Earth flyby':()=>world([body('earth','Earth',1000,8,'#7dbaff',0,0),body('probe','Voyager',.1,1.4,'#7ce5b1',-120,-80,5,1.8,'earth')]),
 'Jupiter slingshot':()=>world([body('sun','Sun',18000,10,'#ffbd70',0,0),body('jupiter','Jupiter',120,.5,'#d79aff',103,171.5,-7.27,4.37,'sun'),body('probe','Juno',.02,.1,'#7ce5b1',100,0,0,13.856,'sun')]),
 'Escape':()=>world([body('earth','Earth',1000,8,'#7dbaff',0,0),body('probe','Escape probe',.1,1.4,'#7ce5b1',35,0,0,9,'earth')]),
 'Empty':()=>world([])
};
