import test from 'node:test';
import assert from 'node:assert/strict';
import * as physics from '../web/src/engine/physics.ts';
import * as types from '../web/src/engine/types.ts';
import { acceptApsisMarker } from '../web/src/prediction/markers.ts';
import { launchVelocityForDrag, worldVelocityFromRelative } from '../web/src/input/launch.ts';
import { cameraForWorld } from '../web/src/input/camera.ts';
import { defaultFocusId } from '../web/src/presets/focus.ts';
import { presets } from '../web/src/presets/index.ts';
import { recordPosition, TRAIL_LIMIT } from '../web/src/trails.ts';
import { predict } from '../web/src/prediction/predict.ts';
const body=(id,mass,x,y,vx,vy,radius=0.1)=>({id,name:id,mass,radius,color:'#fff',pos:{x,y},vel:{x:vx,y:vy},trail:[]});
const world=(bodies,G=1,dt=.001,collisions=false)=>({bodies,time:0,G,dt,softening:0,collisions});

test('pairwise acceleration preserves equal and opposite force',()=>{
 const [a,b]=[body('a',2,0,0,0,0),body('b',3,4,0,0,0)];const acc=physics.accelerations([a,b],1,0);
 assert.ok(Math.abs(2*acc[0].x+3*acc[1].x)<1e-12);assert.equal(acc[0].y,0);assert.equal(acc[1].y,0);
});
test('velocity Verlet keeps an isolated two-body orbit bounded in energy',()=>{
 const w=world([body('a',1,-.5,0,0,-.5),body('b',1,.5,0,0,.5)],1,.01);const e0=physics.diagnostics(w.bodies,w.G,w.softening).energy;
 for(let i=0;i<10000;i++)physics.step(w);const e1=physics.diagnostics(w.bodies,w.G,w.softening).energy;
 assert.ok(Math.abs((e1-e0)/e0)<2e-4);assert.ok(Math.hypot(...Object.values(physics.diagnostics(w.bodies,w.G,w.softening).momentum))<1e-10);
});
test('osculating elliptical periapsis, apoapsis and period match analytical values',()=>{
 const center=body('c',1,0,0,0,0,0),e=.4,rp=6,mu=1,v=Math.sqrt(mu*(1+e)/rp),sat=body('s',0,6,0,0,v,0),o=physics.elements(sat,center,1);
 assert.ok(Math.abs(o.periapsis-6)<1e-10);assert.ok(Math.abs(o.apoapsis-14)<1e-10);assert.ok(Math.abs(o.period-198.691765)<.002);
});
test('hyperbolic orbit has finite periapsis and no apoapsis or period',()=>{
 const c=body('c',1,0,0,0,0,0),s=body('s',0,6,0,0,1,0),o=physics.elements(s,c,1);
 assert.ok(o.eccentricity>1);assert.ok(Number.isFinite(o.periapsis));assert.equal(o.apoapsis,Infinity);assert.equal(o.period,Infinity);
});
test('Laplace SOI scaling follows the fifth-root mass ratio',()=>{
 assert.ok(Math.abs(physics.soi(100,1,32)-25)<1e-12);
});
test('merge conserves mass and linear momentum',()=>{
 const a=body('a',2,0,0,3,1,1),b=body('b',3,1,0,-1,2,1),bs=[a,b];physics.mergeCollisions(bs);
 assert.equal(bs.length,1);assert.equal(bs[0].mass,5);assert.ok(Math.abs(bs[0].vel.x-.6)<1e-12);assert.ok(Math.abs(bs[0].vel.y-1.6)<1e-12);assert.ok(Math.abs(bs[0].radius-Math.cbrt(2))<1e-12);
});
test('prediction snapshot cloning leaves the live state untouched',()=>{
 const w=world([body('a',1,0,0,0,0),body('b',1,3,0,0,0)]),copy=types.cloneWorld(w);physics.step(copy);
 assert.equal(w.time,0);assert.equal(w.bodies[0].pos.x,0);assert.equal(copy.time,.001);
});
test('apsis markers keep only the next Pe and Ap for a body',()=>{
 const seen=new Set();
 assert.equal(acceptApsisMarker('Pe','probe',.3,seen),true);
 assert.equal(acceptApsisMarker('Pe','probe',.3,seen),false);
 assert.equal(acceptApsisMarker('Ap','probe',.3,seen),true);
 assert.equal(acceptApsisMarker('Ap','probe',.3,seen),false);
 assert.equal(acceptApsisMarker('Pe','moon',.3,seen),true);
});
test('apsis markers suppress near-circular radial noise',()=>{
 const seen=new Set();
 assert.equal(acceptApsisMarker('Pe','moon',.0149,seen),false);
 assert.equal(acceptApsisMarker('Ap','moon',.01,seen),false);
 assert.equal(seen.size,0);
});
test('150 px launch drag maps to circular speed and inherits parent velocity',()=>{
 const parent=body('earth',81,0,0,3,-2,7),w=world([parent],.8,.01),position={x:10,y:0},circular=Math.sqrt(.8*(81+.08)/10);
 const relative=launchVelocityForDrag(w,'earth',position,{x:150,y:0});
 assert.ok(Math.abs(relative.x-circular)<1e-12);assert.equal(relative.y,0);
 assert.deepEqual(worldVelocityFromRelative(w,'earth',relative),{x:relative.x+3,y:-2});
});
test('circular-speed launch preview follows a curved orbit',()=>{
 const center=body('earth',81,0,0,0,0,7),w=world([center],.8,.01),position={x:10,y:0},velocity=launchVelocityForDrag(w,'earth',position,{x:0,y:150}),craft=body('craft',.08,position.x,position.y,velocity.x,velocity.y,.1),snapshot=world([center,craft],.8,.01),path=predict(snapshot,Math.PI*Math.sqrt(10**3/(.8*81)),9,'craft').paths.get('craft');
 assert.ok(path.some(p=>Math.abs(p.x-10)>2));assert.ok(path.some(p=>Math.abs(p.y)>2));
});
test('all non-empty presets frame their bodies at desktop and mobile sizes',()=>{
 for(const [name,create] of Object.entries(presets)){const bodies=create().bodies;if(!bodies.length)continue;for(const [width,height,inset] of [[1487,1058,350],[390,844,28]]){const camera=cameraForWorld(bodies,width,height,inset),points=bodies.flatMap(b=>[{x:width/2+(b.pos.x-b.radius-camera.x)*camera.zoom,y:height/2+(b.pos.y-b.radius-camera.y)*camera.zoom},{x:width/2+(b.pos.x+b.radius-camera.x)*camera.zoom,y:height/2+(b.pos.y+b.radius-camera.y)*camera.zoom}]);assert.ok(points.every(p=>p.x>=0&&p.x<=width-inset&&p.y>=0&&p.y<=height),`${name} clipped at ${width}px`)}}
});
test('prediction-aware framing includes the selected path while capping outliers',()=>{
 const bodies=presets['Jupiter slingshot']().bodies,base=cameraForWorld(bodies,1487,1058,350),fitted=cameraForWorld(bodies,1487,1058,350,[{x:1e7,y:-1e7}]);
 assert.ok(fitted.zoom>base.zoom*.2);assert.ok(fitted.zoom<base.zoom);
 for(const b of bodies){const x=1487/2+(b.pos.x-fitted.x)*fitted.zoom,y=1058/2+(b.pos.y-fitted.y)*fitted.zoom;assert.ok(x>=0&&x<=1137&&y>=0&&y<=1058,`${b.name} clipped after prediction fit`)}
});
test('Jupiter camera framing includes Sun, Jupiter, Juno, and its capped forecast',()=>{
 const w=presets['Jupiter slingshot'](),craft=w.bodies.find(b=>b.id==='probe'),parent=w.bodies.find(b=>b.id==='sun'),period=physics.elements(craft,parent,w.G).period,horizon=Math.ceil(period*1.2/w.dt)*w.dt,result=predict(w,horizon,13,craft.id),path=result.paths.get(craft.id),camera=cameraForWorld(w.bodies,1487,1058,350,path);
 assert.ok(result.events.some(event=>event.kind==='SOI entry'&&event.other==='jupiter'));
 for(const b of w.bodies){const x=1487/2+(b.pos.x-camera.x)*camera.zoom,y=1058/2+(b.pos.y-camera.y)*camera.zoom;assert.ok(x>=0&&x<=1137&&y>=0&&y<=1058,`${b.name} should be in the framed view`)}
 assert.ok(path.every(p=>{const x=1487/2+(p.x-camera.x)*camera.zoom,y=1058/2+(p.y-camera.y)*camera.zoom;return x>=0&&x<=1137&&y>=0&&y<=1058}),'capped Juno forecast should remain visible');
});
test('preset focus defaults to the interesting craft/body',()=>{
 const expected={'Classic Sun–Earth–Moon':'earth','Lunar transfer':'probe','Binary stars':'b','Figure eight':'c','Earth orbit':'probe','Earth flyby':'probe','Jupiter slingshot':'probe',Escape:'probe'};
 for(const [name,id] of Object.entries(expected))assert.equal(defaultFocusId(name,presets[name]().bodies),id,name);
});
test('Lunar transfer and Jupiter slingshot enter their target SOIs',()=>{
 for(const [name,target] of [['Lunar transfer','moon'],['Jupiter slingshot','jupiter']]){const w=presets[name](),craft=w.bodies.find(b=>b.id==='probe'),parent=w.bodies.find(b=>b.id===craft.parent),period=physics.elements(craft,parent,w.G).period,horizon=Math.min(5000,Math.max(200,Math.ceil(period*1.2/w.dt)))*w.dt,result=predict(w,horizon,7,craft.id);assert.ok(result.events.some(event=>event.kind==='SOI entry'&&event.body===craft.id&&event.other===target),`${name} needs a ${target} SOI entry`);if(name==='Jupiter slingshot'){assert.equal(result.events.some(event=>event.kind==='Impact'),false,'Juno must pass Jupiter without colliding');assert.ok(result.events.some(event=>event.kind==='Closest approach'&&event.body===craft.id&&event.other===target),'Juno should have a closest-approach marker');assert.equal(result.paths.get(craft.id).length,result.steps+1,'Juno forecast should continue through the encounter')}}
});
test('Earth flyby is hyperbolic and passes Earth without impact',()=>{
 const w=presets['Earth flyby'](),earth=w.bodies.find(b=>b.id==='earth'),craft=w.bodies.find(b=>b.id==='probe'),orbit=physics.elements(craft,earth,w.G),result=predict(w,Math.max(1200,w.dt*4200),8,craft.id),craftPath=result.paths.get(craft.id),earthPath=result.paths.get(earth.id),distance=Math.min(...craftPath.map((p,i)=>Math.hypot(p.x-earthPath[i].x,p.y-earthPath[i].y)));
 assert.ok(orbit.eccentricity>1);assert.ok(distance>earth.radius+craft.radius);assert.ok(distance<30);assert.ok(result.events.some(event=>event.kind==='Closest approach'&&event.body==='probe'&&event.other==='earth'));
});
test('impact markers point to the actual merged pair',()=>{
 const w=world([body('sun',100,0,0,0,0,1),body('craft',1,1.5,0,0,0,1)],1,.01,true),result=predict(w,.01,11,'craft'),impact=result.events.find(event=>event.kind==='Impact');
 assert.equal(impact.body,'craft');assert.equal(impact.other,'sun');assert.ok(Math.abs(impact.pos.x)<1);
});

test('bounded trails retain a complete classic orbit and the current position', () => {
  const w = presets['Classic Sun–Earth–Moon']();
  for (const b of w.bodies) recordPosition(b.trail, b.pos);
  for (let i = 0; i < 22000; i++) {
    physics.step(w);
    for (const b of w.bodies) {
      recordPosition(b.trail, b.pos);
      assert.ok(b.trail.length <= TRAIL_LIMIT);
    }
  }
  for (const b of w.bodies.filter(b => b.parent)) {
    assert.deepEqual(b.trail.at(-1), b.pos);
    let angle = 0;
    for (let i = 1; i < b.trail.length; i++) {
      const a = b.trail[i-1], c = b.trail[i];
      const turn = Math.atan2(a.x*c.y - a.y*c.x, a.x*c.x + a.y*c.y);
      assert.ok(Math.abs(turn) < .15, b.name + ' has a gap in the orbit');
      angle += turn;
    }
    assert.ok(angle >= 2*Math.PI, b.name + ' should retain a full revolution around the Sun');
  }
});

test('trail compaction preserves a sharp turn and ignores stationary samples', () => {
  const trail = [];
  for (let i = 0; i < 3 * TRAIL_LIMIT; i++) recordPosition(trail, {x: Math.min(i, 100), y: Math.max(0, i-100)});
  assert.deepEqual(trail[0], {x: 0, y: 0});
  assert.ok(trail.some(p => p.x === 100 && p.y === 0));
  const count = trail.length;
  recordPosition(trail, {...trail.at(-1)});
  assert.equal(trail.length, count);
});
