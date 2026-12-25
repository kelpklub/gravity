import type { Body } from '../engine/types.ts';

const focusByPreset:Record<string,string>={
  'Classic Sun–Earth–Moon':'earth',
  'Lunar transfer':'probe',
  'Binary stars':'b',
  'Figure eight':'c',
  'Earth orbit':'probe',
  'Earth flyby':'probe',
  'Jupiter slingshot':'probe',
  Escape:'probe',
};
export function defaultFocusId(preset:string,bodies:Body[]):string {
  const preferred=focusByPreset[preset];
  return bodies.some(body=>body.id===preferred)?preferred:bodies[0]?.id||'';
}
