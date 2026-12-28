// Planar response of the distant tier, identified from the physical controllers.
// Row order is roster order. Entries 0,1 come from Traits (nominal, upper m/s).
// The remaining coefficients are fit jointly by training/travel-fit.mjs.
// No animation, contacts, positions or per-agent allocation in the predictor.
const coefficients: readonly number[][] = [
  // travel-fit begin
  [0.6,1.312871,1.153145,0.573837,0.465143,-0.176273,0.114817,0.703538,0.448332,0.713865,0.212874,0.677352], // office_worker
  [0.95,1.269016,1.089461,0.478948,-0.19338,-0.012911,-0.110445,0.698893,0.360913,0.851083,0.100728,0.895454], // hoodie_premium
  [0.6,1.255426,1.204389,0.878227,-0.005896,-0.279667,0.012231,0.325284,0.606975,0.683525,0.091356,0.686106], // nurse
  [0.45,1.30519,1.346527,0.883652,0.524994,0.137773,0.034426,0.80124,0.431909,0.473631,0.297579,0.352323], // farmer
  [0.17,0.212979,1.078135,0.78364,0.060127,-0.026692,-0.00566,0.980153,0,0.106673,0,-0.4], // legless
  [1.15,1.278172,1.023501,0.591799,-0.170844,0.070655,-0.111502,0.726979,0.279,0.805046,0.304028,0.637171], // hoodie_teen
  [0.9,1.303181,1.032426,0.903012,-0.091343,0.226777,-0.106503,0.280759,0.492608,0.724369,0.02848,1.084922], // one_arm
  [0.65,1.198541,0.969705,0.751203,0.147103,-0.332542,0.022307,0.527641,0.285859,0.334229,0.114995,0.322451], // mutant_arm
  [0.95,1.496695,0.844635,0.887581,0.0246,-0.090626,-0.084949,0.374053,0.405996,0.607793,1.126612,1.15], // lanky_stalker
  [0.5,1.304348,1.271575,0.814546,-0.180191,0.226972,-0.056395,0.592244,0.441552,0.529188,0.096542,0.443786], // builder
  [0.4,1.245764,1.021817,0.902162,-0.203695,0.090111,-0.040161,0.383139,0.40382,0.102646,0.071524,1.15], // bloated_giant
  // travel-fit end
];

/** Smooth a desired direction and speed into heading and momentum in place.
 * The crowd still owns routing, clearance, integration and stride phase.
 * dt <= .05 is enforced by CrowdFlow. A zero command coasts to rest. */
export function travel(
  rig:number, dt:number, ux:number, uy:number, speed:number,
  yaw:Float32Array, vx:Float32Array, vy:Float32Array, i:number, waypoint=false,
  row:readonly number[]=coefficients[rig]
) {
  const effort=Math.min(row[1],speed)/row[0], delta=effort-1;
  const drift=row[4]+row[5]*delta;
  // A grid waypoint represents a required travel direction. Countersteer
  // by the learned steady-state slip when the route is blocked. Otherwise
  // an asymmetric gait can pin the disk to the outer corner of an obstacle.
  const target=ux*ux+uy*uy>1e-12 ? Math.atan2(uy,ux)+row[6]-(waypoint?drift:0) : yaw[i];
  let turn=target-yaw[i];
  if(turn>Math.PI) turn-=2*Math.PI;
  if(turn< -Math.PI) turn+=2*Math.PI;
  // Backward half-step correction keeps lag similar at 20, 30 and 60 Hz.
  const facing=yaw[i]+turn*dt/(row[7]+dt*.5+row[8]*Math.abs(turn));
  yaw[i]=facing>Math.PI ? facing-2*Math.PI : facing< -Math.PI ? facing+2*Math.PI : facing;
  // Alongside forward speed, learn asymmetric side drift and its pace
  // dependence. Steering lead vanishes continuously at a full reversal.
  const heading=facing-row[6]+drift+row[11]*turn*(1-Math.abs(turn)/Math.PI);
  const gain=Math.max(0,Math.min(1.8,1.8*effort,row[2]+row[3]*delta));
  const v=row[0]*gain/(1+row[10]*turn*turn), a=dt/(row[9]+dt*.5);
  vx[i]+=(Math.cos(heading)*v-vx[i])*a;
  vy[i]+=(Math.sin(heading)*v-vy[i])*a;
}
