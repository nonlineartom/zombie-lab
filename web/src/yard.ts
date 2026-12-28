// Quarantine yard. All dimensions here are in the simulation frame, Z up.
// The arena file owns the solid volumes. Ribs, catches, paint and seams are surface detail.
import * as THREE from 'three';
import { HX, HY, obstacles, slopes, type Obstacle } from './arena.ts';
import type { BankBlock } from './hordeWorld.ts';

const clean=import.meta.env.DEV&&typeof location!=='undefined'&&new URLSearchParams(location.search).has('cine');
type Platform = Pick<Obstacle, 'x' | 'y' | 'w' | 'd' | 'h'>;
const sides = [-1, 1];
const steel = 0x384344, black = 0x242b2b, tin = 0x8c948d, warning = 0xe9ad41;
function randomSource() {
  let state = 4961;
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
}
function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c.getContext('2d')!;
}
function mapFrom(g: CanvasRenderingContext2D) {
  const tex = new THREE.CanvasTexture(g.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// A tile of seamless aggregate, stains and rain streaks. Reused at metre scale on every surface.
function wearMap(random: () => number) {
  const n = 512, g = canvas(n, n);
  for (const [w, h, alpha] of [[6, 6, 1], [19, 19, .44], [64, 64, .31], [153, 153, .26], [n, n, .35]]) {
    const t = canvas(w + 1, h + 1), im = t.createImageData(w + 1, h + 1);
    for (let i = 0; i < im.data.length; i += 4) {
      const v = random() * 255;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255;
    }
    t.putImageData(im, 0, 0);
    t.drawImage(t.canvas, 0, 0, w, 1, 0, h, w, 1);
    t.drawImage(t.canvas, 0, 0, 1, h + 1, w, 0, 1, h + 1);
    g.globalAlpha = alpha;
    g.drawImage(t.canvas, -n / (2 * w), -n / (2 * h), n + n / w, n + n / h);
  }
  const tex = new THREE.CanvasTexture(g.canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function weathered(wear: THREE.Texture, paint?: THREE.CanvasTexture) {
  const mat = new THREE.MeshStandardMaterial({ map: paint ?? null, roughness: .79 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.yardWear = { value: wear };
    sh.vertexShader = 'varying vec3 surface;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 at = (instanceMatrix * vec4(position,1.)).xyz;
        surface = vec3(mix(vec2(at.x+at.y, at.z), at.xy, abs(normal.z)), at.z);
      #else
        surface = vec3(position.xy, 1.);
      #endif`);
    sh.fragmentShader = 'varying vec3 surface; uniform sampler2D yardWear;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p = surface.xy;
        float stone = texture2D(yardWear,p*.47).r;
        float fine = texture2D(yardWear,p*1.73).r;
        float broad = texture2D(yardWear,p*.083).r;
        diffuseColor.rgb *= max(.42, 1. + (stone-.5)*1.15 + (fine-.5)*.78 + (broad-.5)*1.4);
        #ifndef USE_MAP
          float streak = texture2D(yardWear,p*vec2(.75,.075)).r;
          diffuseColor.rgb *= (.55 + .45*smoothstep(0.,.32,surface.z)) * (1. + (streak-.5)*1.06);
        #else
          float wet = 1. - smoothstep(.378,.46,broad*.61 + stone*.33 + fine*.06);
          diffuseColor.rgb *= mix(vec3(1.),vec3(.48,.55,.6),wet);
        #endif`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        #ifdef USE_MAP
          roughnessFactor = mix(.82,.31,wet);
        #endif`);
  };
  return mat;
}

function paving(random: () => number, platform?: Platform) {
  const scale = 112, w = 2 * HX * scale, h = 2 * HY * scale;
  const g = canvas(w, h), ink = canvas(w, h);
  // Canvas Y points down, so draw features in metres using -Y.
  for (const c of [g, ink]) { c.translate(w / 2, h / 2); c.scale(scale, scale); }
  g.fillStyle = '#373d3b'; g.fillRect(-HX, -HY, HX * 2, HY * 2);
  for (let x = -HX; x < HX; x += 2.5) for (let y = -HY; y < HY; y += 4) {
    const t = Math.floor(118 + random() * 12);
    g.fillStyle = `rgb(${t},${t+3},${t-3})`; g.fillRect(x+.008, y+.008, 2.484, 3.984);
    g.strokeStyle = '#c0bdab77'; g.lineWidth = .008; g.strokeRect(x+.018, y+.018, 2.464, 3.964);
    for (let i = 0; i < 2; i++) {
      let cx = x, cy = y + random() * 4;
      g.strokeStyle = '#35393282'; g.lineWidth = .004 + random() * .009;
      g.beginPath(); g.moveTo(cx, cy);
      for (let j = 0; j < 11; j++) { cx += random() * .105; cy += random() * .17 - .085; g.lineTo(cx, cy); }
      g.stroke();
    }
  }
  // Transport lane, old bay markings and grated runoff channels.
  for (const s of sides) {
    ink.strokeStyle = '#e0e0c1'; ink.lineWidth = .055;
    ink.strokeRect(-HX + .56, -HY + .56, 2 * HX - 1.12, 2 * HY - 1.12);
    for (let i = 0; i < 13; i++) {
      const x = -8.9 + i * 1.45;
      g.fillStyle = '#515851'; g.fillRect(x, s * 6.46 - .116, 1.43, .232);
      g.fillStyle = '#272e2c'; for (let k = 0; k < 22; k++) g.fillRect(x + .031 + k * .064, s * 6.46 - .093, .031, .186);
    }
    if (platform) continue;
    ink.fillStyle = '#e5b548'; ink.fillRect(-HX, s * 1.04 - .046, 2 * HX, .092);
    for (let i = 0; i < 20; i++) ink.fillRect(-HX + i, s * 1.26 - .028, .55, .056);
    // Faded tyre sweeps.
    for (let i=0;i<11;i++) {
      g.strokeStyle = '#1f292614'; g.lineWidth = .023;
      g.beginPath(); g.moveTo(HX, s*.71 + (i-5)*.024); g.bezierCurveTo(-6, s*.71 + (i-5)*.024, -6, s*.71, -8.2+i*.022, HY); g.stroke();
    }
    ink.save(); ink.translate(s * (HX - 1.8), 0); ink.rotate(s === 1 ? Math.PI : 0);
    ink.fillStyle = '#ebe2c2'; ink.fillRect(-.74, -.076, .85, .152);
    ink.beginPath(); ink.moveTo(.09,-.33); ink.lineTo(.71,0); ink.lineTo(.09,.33); ink.fill(); ink.restore();
  }
  for (const { x, y, w, d } of platform ? [platform] : obstacles) {
    // Ambient occlusion and dust concentrated at the feet of the set pieces.
    for (let i = 1; i <= 15; i++) {
      const r = .002 * i * i;
      g.fillStyle = '#1923210e'; g.fillRect(x-w/2-r,-y-d/2-r,w+2*r,d+2*r);
    }
    if (d > 1) {
      ink.lineWidth = .046; ink.strokeStyle = platform ? '#e5b548' : '#e9dec5'; ink.setLineDash([.5,.12]);
      ink.strokeRect(x-w/2-.21, -y-d/2-.21, w+.42,d+.42);
    }
  }
  for (let i = 0; i < 30; i++) {
    g.strokeStyle = '#1a24210d'; g.lineWidth = .055;
    g.strokeRect(-HX+i*.027, -HY+i*.027, HX*2-i*.054, HY*2-i*.054);
  }
  ink.font = 'bold 1.18px Helvetica, Arial'; ink.textAlign = 'center'; ink.fillStyle = '#f3e7c9';
  for (const s of sides) {
    ink.save(); ink.translate(s * 7.74, -s * 3.94); ink.rotate(-s * Math.PI / 2); ink.scale(.79,1);
    if(!clean)ink.fillText(s === 1 ? '02' : '01',0,.42); ink.restore();
  }
  ink.globalCompositeOperation = 'destination-out';
  ink.fillStyle = '#000b';
  for (let i = 0; i < 14000; i++) ink.fillRect(random()*HX*2-HX, random()*HY*2-HY, random()*.14, random()*.047);
  g.resetTransform(); g.globalAlpha = .68; g.drawImage(ink.canvas,0,0); ink.canvas.width = 0;
  return mapFrom(g);
}

// Batch the steelwork, crates, buildings and trim. Each cutaway side needs only one solid draw.
class Kit {
  private poses: THREE.Matrix4[] = [];
  private paints: number[] = [];
  block({size,pos,quat}:BankBlock,paint:number){
    const [w,x,y,z]=quat;
    this.poses.push(new THREE.Matrix4().compose(new THREE.Vector3(...pos),
      new THREE.Quaternion(x,y,z,w),new THREE.Vector3(...size).multiplyScalar(2)));
    this.paints.push(paint);
  }
  place(x:number, y:number, z:number, w:number, d:number, h:number, paint:number, pitch=0, yaw=0) {
    const pose = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, pitch, yaw, 'ZYX'));
    pose.scale(new THREE.Vector3(w,d,h)); pose.setPosition(x,y,z);
    this.poses.push(pose); this.paints.push(paint);
  }
  draw(group: THREE.Group, mat: THREE.Material, cast = false) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), mat, this.poses.length);
    this.poses.forEach((m,i) => { mesh.setMatrixAt(i,m); mesh.setColorAt(i,new THREE.Color(this.paints[i])); });
    mesh.castShadow = cast; mesh.receiveShadow = true; group.add(mesh);
  }
}

// Painted labels face local -Y. They are attached to the physical walls and container doors.
function stencil(group:THREE.Group, x:number, y:number, z:number, w:number, h:number, label:string, yaw=0) {
  const g = canvas(512, Math.round(512*h/w)), height = g.canvas.height;
  g.font = '900 ' + Math.round(height*1.2) + 'px Helvetica, Arial';
  g.textAlign = 'center'; g.fillStyle = '#f5ead1'; if(!clean)g.fillText(label, 256, height*.94, 504);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w,h), new THREE.MeshStandardMaterial({map:mapFrom(g), transparent:true, opacity:.83, depthWrite:false}));
  plane.rotation.set(Math.PI/2,0,yaw,'ZXY'); plane.position.set(x,y,z); plane.receiveShadow = true; group.add(plane);
}

function freight(kit:Kit, world:THREE.Group, b:Obstacle) {
  const { x,y,w,d,h } = b;
  if (b.kind === 'container') {
    const red = 0x96412c, rust = 0x723728;
    kit.place(x,y,h/2,w-.078,d-.1,h-.11,rust);
    for (const s of sides) {
      for (let i = 0; i < 18; i++) kit.place(x+s*(w/2-.019),y+d*((i+.5)/18-.5),h/2,.04,.095,h-.12,red);
      for (const z of [.06,h-.06]) {
        kit.place(x+s*(w/2-.05),y,z,.1,d,.12,rust);
        kit.place(x,y+s*(d/2-.05),z,w-.2,.1,.12,rust);
      }
      for (const k of sides) {
        kit.place(x+s*(w/2-.06),y+k*(d/2-.055),h/2,.12,.11,h,red);
        kit.place(x+k*w*.225,y+s*(d/2-.055),h/2,w*.435,.044,h-.28,red);
        for (const a of [.084,.35]) {
          kit.place(x+k*w*a,y+s*(d/2-.011),h/2,.029,.027,h-.25,tin);
          for (const z of [.33,h-.38,.89]) kit.place(x+k*w*a,y+s*(d/2-.014),z,.061,.045,.066,steel);
        }
      }
      stencil(world,x,y+s*(d/2+.012),h*.69,.56,.23,'Q 03',s===1?Math.PI:0);
    }
    for (let i=0;i<14;i++) kit.place(x,y+d*((i+.5)/14-.5),h-.032,w-.17,.126,.047,red);
  } else if (b.kind === 'barrier') {
    const along = d > w, l = Math.max(w,d), depth = Math.min(w,d);
    const part = (u:number,v:number,z:number,a:number,b:number,c:number,color:number, pitch=0) =>
      kit.place(x+(along?-v:u),y+(along?u:v),z,a,b,c,color,pitch,along?Math.PI/2:0);
    part(0,0,h*.5,l,depth-.05,h-.036,0x999b91);
    part(0,0,.091,l,depth,.182,0x5c615e);
    part(0,0,h-.041,l,depth-.018,.082,0xb5b4a5);
    for (const s of sides) {
      part(0,s*(depth/2-.022),h-.235,l-.08,.01,.225,0x292f2e);
      const count = Math.floor(l/.382);
      for (let i=0;i<count;i++) part(l*((i+.5)/count-.5),s*(depth/2-.014),h-.235,.115,.009,.235,warning,-.62);
      for (const t of sides) {
        part(t*l*.29,s*(depth/2-.023),.12,.31,.06,.104,black);
        part(t*l*.35,s*(depth/2-.023),h*.43,.058,.038,.058,steel);
      }
      part(s*(l/2-.002),0,h*.58,.009,depth-.072,.15,warning);
      part(s*(l/2-.116),0,h,.148,depth-.02,.008,warning);
    }
  } else {
    const ochre = 0x94704c, pale = 0xb19467;
    kit.place(x,y,h/2,w-.11,d-.11,h-.14,0x634931);
    for (const s of sides) {
      const n = Math.ceil(w/.178), m = Math.ceil(d/.178);
      for (let i=0;i<n;i++) {
        const px = x + w*((i+.5)/n-.5);
        kit.place(px,y+s*(d/2-.047),h/2,w/n-.007,.04,h-.16,i%3?ochre:0x876541);
        if (s===1) kit.place(px,y,h-.063,w/n-.008,d-.08,.052,i%3?ochre:0x896944);
      }
      for (let i=0;i<m;i++) kit.place(x+s*(w/2-.047),y+d*((i+.5)/m-.5),h/2,.04,d/m-.007,h-.16,i%2?ochre:0x896944);
      for (const z of [.057,h-.057]) {
        kit.place(x,y+s*(d/2-.05),z,w,.1,.114,pale);
        kit.place(x+s*(w/2-.05),y,z,.1,d-.2,.114,pale);
      }
      for (const k of sides) {
        kit.place(x+k*(w/2-.05),y+s*(d/2-.048),h/2,.1,.094,h-.22,pale);
        kit.place(x+k*w*.286,y+s*d/2,h/2,.054,.01,h,steel);
      }
      kit.place(x+s*w*.286,y,h,.054,d,.01,steel);
      kit.place(x+s*(w/2-.019),y,h/2,Math.hypot(d-.23,h-.25),.034,.083,pale,s*Math.atan2(h-.25,d-.23),Math.PI/2);
    }
  }
}

function deck(kit:Kit) {
  for (const {x,y,z,w,d,h,angle} of slopes) {
    kit.place(x,y,z,w,d,h,angle===0 ? 0x686e69 : 0x80847f,angle);
    const c = Math.cos(angle), s = Math.sin(angle);
    const stripe = (u:number,v:number,l:number,b:number,paint:number) =>
      kit.place(x + c*u + s*(h/2+.002), y+v, z - s*u + c*(h/2+.002), l,b,.004,paint,angle);
    for (const side of sides) {
      stripe(0,side*1.04,w,.092,warning);
      stripe(0,side*1.207,w,.08,steel);
      stripe(side*(w/2-.036),0,.049,2,steel);
    }
    if (s) {
      for (let i=0; i<13; i++) stripe((i-6)*.148,0,.021,1.97,0x6d736f);
    } else {
      // Slotted plate at the top of the ramp.
      for (let i=0; i<8; i++) stripe((i-3.5)*.164,0,.023,1.98,0x3e4645);
    }
  }
}

// One uninterrupted collision face. Every detail, including the measuring marks,
// is paint on that face so there are no apparent footholds or overhanging lips.
function testPlatform(group:THREE.Group, {x,y,w,d,h}:Platform, wear:THREE.CanvasTexture) {
  const random = randomSource();
  function surface(width:number, height:number, top=false) {
    const px = 240, g = canvas(Math.round(width*px), Math.round(height*px));
    g.scale(g.canvas.width/width, g.canvas.height/height);
    g.fillStyle = top ? '#757f7b' : '#939a90'; g.fillRect(0,0,width,height);
    const panels = Math.ceil(width/1.45);
    for (let i=0; i<panels; i++) {
      const u = width*i/panels;
      g.fillStyle = i%2 ? '#394b500d' : '#efe2b60a'; g.fillRect(u,0,width/panels,height);
      if (i===0) continue;
      g.fillStyle = '#323e3ec7'; g.fillRect(u-.008,0,.012,height);
      g.fillStyle = '#e6dfcca6'; g.fillRect(u+.004,0,.006,height);
      for (const v of [.33, height-.33]) for (const s of sides) {
        g.beginPath(); g.arc(u+s*.068,v,.017,0,2*Math.PI); g.fillStyle='#414946'; g.fill();
        if (!top) {
          const run = g.createLinearGradient(0,v,0,v+.28);
          run.addColorStop(0,'#75381d66'); run.addColorStop(1,'#813d1c00');
          g.fillStyle=run; g.fillRect(u+s*.068-.013,v,.022,.28);
        }
      }
    }
    if (top) {
      g.strokeStyle='#384544'; g.lineWidth=.058; g.strokeRect(.029,.029,width-.058,height-.058);
      g.strokeStyle='#eabd62'; g.lineWidth=.07; g.strokeRect(.13,.13,width-.26,height-.26);
      g.strokeStyle='#ede5cb'; g.lineWidth=.025; g.setLineDash([.14,.16]);
      g.strokeRect(.23,.23,width-.46,height-.46);
    } else {
      const base = g.createLinearGradient(0,height-.55,0,height);
      base.addColorStop(0,'#18292600'); base.addColorStop(1,'#182926c9');
      g.fillStyle=base; g.fillRect(0,height-.55,width,.55);
      g.fillStyle='#303a3a'; g.fillRect(0,0,width,.152);
      for (let u=-.09;u<width;u+=.25) {
        g.fillStyle='#dfad50'; g.beginPath(); g.moveTo(u, .016); g.lineTo(u+.115, .016);
        g.lineTo(u+.20, .133); g.lineTo(u+.085, .133); g.fill();
      }
      if(!clean){
      // Ticks rise from the floor in exact decimetres, with a half-metre cadence.
      const label = (text:string, u:number,v:number,size:number,limit:number) => {
        g.save(); g.scale(1/px,1/px); g.textBaseline='middle';
        g.font='900 '+Math.round(size*px)+'px Helvetica, Arial';
        g.fillText(text,u*px,v*px,limit*px); g.restore();
      };
      for (const side of sides) {
        const edge = side===1 ? .045 : width-.045;
        g.fillStyle='#29383bd9'; g.fillRect(edge,.152,side*.45,height-.152);
        g.fillStyle='#eee4c8'; g.textAlign=side===1?'left':'right';
        for (let i=1; i/10<height-.20; i++) {
          const v=height-i/10, major=i%5===0;
          g.fillRect(edge,v-(major?.011:.005),side*(major?.156:.073),major?.022:.01);
          if (!major) continue;
          label((i/10).toFixed(1),edge+side*.191,v,i%10===0?.16:.11,.23);
        }
      }
      g.fillStyle='#283537'; g.textAlign='center';
      label(height.toFixed(2)+' m',width/2,.395,.245,width-.98);
      }
    }
    // Abrasion runs through the markings as well as the concrete.
    g.fillStyle='#858a80a6';
    for (let i=0;i<width*height*670;i++) g.fillRect(random()*width,random()*height,random()*.028,random()*.012);
    g.globalCompositeOperation='overlay';
    for (const span of [1.9,.47]) {
      for (let u=0;u<width;u+=span) for (let v=0;v<height;v+=span) g.drawImage(wear.image,u,v,span,span);
    }
    return new THREE.MeshStandardMaterial({map:mapFrom(g),roughness:top?.63:.84});
  }
  const front=surface(d,h), ends=surface(w,h), roof=surface(w,d,true);
  const block = new THREE.Mesh(new THREE.BoxGeometry(w,h,d).rotateX(Math.PI/2), [front,front,roof,roof,ends,ends]);
  block.position.set(x,y,h/2);
  block.castShadow=block.receiveShadow=true;
  group.add(block);
}

function lampMap() {
  const g = canvas(128,128), glow = g.createRadialGradient(64,64,0,64,64,64);
  glow.addColorStop(0,'#fff4d0'); glow.addColorStop(.095,'#ffd286cd');
  glow.addColorStop(.29,'#ff9d5144'); glow.addColorStop(1,'#ff843300'); g.fillStyle = glow; g.fillRect(0,0,128,128);
  return new THREE.SpriteMaterial({map:mapFrom(g), blending:THREE.AdditiveBlending, transparent:true, depthWrite:false});
}

// Local X runs along the perimeter and +Y points out into the industrial district.
function perimeter(id:number, world:THREE.Group, random:()=>number, material:THREE.Material, bulb:THREE.SpriteMaterial) {
  const group = new THREE.Group(), kit = new Kit(), gate = id%2===1;
  const half = gate ? HY : HX, extent = gate ? HX : HY, theta = id*Math.PI/2;
  const nx = -Math.sin(theta), ny = Math.cos(theta);
  group.position.set(nx*extent, ny*extent, 0); group.rotation.z = theta;
  world.add(group);
  for (let x = -half; x<half; x+=2) {
    kit.place(x+1, .22,1.39,1.983,.37,2.78, random()<.5 ? 0x747e79 : 0x79837f);
    kit.place(x+1, .026,.43,1.986,.035,.86,0x3e5d60);
    kit.place(x+1, .023,.925,1.986,.035,.052,0xa5aa98);
  }
  kit.place(0,.165,2.745,2*half,.36,.11,steel);
  kit.place(0,.29,1.4,half*2,.12,2.8,black);
  for (let a = -half; a<=half; a+=2) {
    kit.place(a, .04,1.41,.107,.085,2.82,0x535c58);
    kit.place(a, .164,3.14,.06,.055,.81,steel);
  }
  for (let i=0;i<4;i++) kit.place(0,.156,2.89+i*.191,2*half,.018,.018,black);
  if (gate) {
    kit.place(0,-.004,1.37,4.18,.027,2.74,black);
    for (let i=0;i<29;i++) kit.place(0,-.026,.055+.09*i,4,.031,.078,0x3f5051);
    for (const s of sides) kit.place(s*2,-.036,1.39,.14,.086,2.78,0x91523e);
    kit.place(0,-.023,2.7,4.23,.15,.2,0x54362e);
    stencil(group,0,-.052,1.57,2.73,.375,'QUARANTINE');
    stencil(group,0,-.052,1.135,1.52,.13,'KEEP CLEAR');
  } else {
    // Observation gallery above one long edge.
    if (id===0) {
      kit.place(1,2.58,2.85,10,3.25,5.7,0x354747);
      kit.place(1,1,4.44,9.88,.13,1.28,0x253338);
      for (let i=0;i<10;i++) {
        kit.place(i-3.5,.91,4.45,.883,.054,1.02,i===2||i===6 ? 0xbf9463 : 0x53686c);
        kit.place(i-3.5,.87,4.64,.9,.06,.065,steel);
      }
      kit.place(1,2.59,5.72,10.55,3.81,.14,black);
      for (const s of sides) kit.place(1+s*4.93,1.02,3.62,.15,.21,4.21,0x965539);
    }
    stencil(group,1,-.007,1.82,1.34,1.1,id===0?'03':'04');
  }
  const n = id === 1 ? '01' : '02';
  if (gate) stencil(group,3,-.008,1.76,1.34,1.07,n);

  for (const side of sides) {
    const at = side*(gate?2.03:5.94);
    kit.place(at,.043,3.17,.096,.103,1.07,black);
    kit.place(at,-.097,3.65,.73,.299,.19,black);
    kit.place(at,-.24,3.633,.615,.022,.128,0xffb662);
    const light = new THREE.Sprite(bulb);
    light.scale.set(1.9,1.3,1); light.position.set(at,-.324,3.627); group.add(light);
  }

  // Sawtooth skyline. Only the courtyard casts shadows, so cutting a wall away never moves the sun.
  for (let x=-33; x<35; x+=5+random()*3) {
    const h=3.4+random()*10, w=5+random()*4, y=13+random()*10, color = random()<.5?0x34444a:0x556362;
    kit.place(x,y,h/2,w,8,h,color);
    kit.place(x,y,h+.1,w+.4,8.4,.2,black);
    kit.place(x-1,y-2,h+.82,2.1,2.3,1.64,steel);
    for (let f=3.34; f<h-.35; f+=2.4) kit.place(x,y-4,f,w*.87,.12,.67,0x27363a);
    if (random()<.6) {
      const top = h+2.6+random()*7;
      kit.place(x+1,y,h+(top-h)/2,.93,.93,top-h,0x663e35);
      kit.place(x+1,y,top-.92,.955,.955,1,0xc2b6a3);
      kit.place(x+1,y,top,1.08,1.08,.25,steel);
    }
  }
  kit.draw(group, material);
  return (eye: THREE.Vector3) => { group.visible = nx*eye.x - ny*eye.z < extent - .13; };
}

export function buildYard(renderer:THREE.WebGLRenderer, scene:THREE.Scene, world:THREE.Group, platform?: Platform, banks?:BankBlock[]) {
  const random = randomSource(), wear = wearMap(random), metal = weathered(wear);
  scene.background = new THREE.Color(0xabbabe);
  const fog = scene.fog = new THREE.Fog(0xabbabe, 9, 47);
  const sun = new THREE.DirectionalLight(0xffdab1, 4.35);
  sun.position.set(-17,15,-11);
  sun.name = 'LGT_Key_Sun'; sun.castShadow = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  sun.shadow.mapSize.set(2048,2048);
  const cam = sun.shadow.camera;
  Object.assign(cam,{left:-13.2,right:13.2,bottom:-11,top:11,near:1,far:51});
  cam.updateProjectionMatrix();
  sun.shadow.bias = -.00011; sun.shadow.normalBias = .013; sun.shadow.radius = 2.2;
  const sky = new THREE.HemisphereLight(0xd2eaff,0x8e8578,1.59);
  sky.name = 'LGT_Fill_Sky';
  const edge = new THREE.DirectionalLight(0xb6dfff,1.42);
  edge.name = 'LGT_Rim_Sky'; edge.position.set(7,2.3,6);
  scene.add(sky,sun,sun.target,edge);

  const g = new THREE.Group(); g.name = 'Quarantine yard'; world.add(g);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2*HX,2*HY), weathered(wear,paving(random,platform)));
  floor.receiveShadow = true; g.add(floor);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(110,110), new THREE.MeshLambertMaterial({color:0x333d3f}));
  apron.position.z = -.15; apron.receiveShadow = true; g.add(apron);
  if (platform) testPlatform(g,platform,wear);
  else {
    const kit = new Kit();
    for (const b of obstacles) freight(kit,g,b);
    deck(kit); kit.draw(g,metal,true);
  }
  if(banks?.length){
    // The projected shadow and the concrete surface come from exactly the
    // same solid boxes as the pressure probes, including the vertical lips.
    const kit=new Kit();
    banks.forEach((b,i)=>{
      const slab=b.name.startsWith('bank_')&&!b.name.includes('stone');
      kit.block(b,slab?(i%2?0x807d71:0x949080):b.name.startsWith('support_')?0x484c4a:0x596668);
      if(!slab)return;
      // Millimetre paint along the two outside borders.
      const [w,x,y,z]=b.quat,rotation=new THREE.Quaternion(x,y,z,w);
      for(const side of sides){
        const p=new THREE.Vector3(0,side*(b.size[1]-.10),b.size[2]+.001).applyQuaternion(rotation);
        p.add(new THREE.Vector3(...b.pos));
        kit.block({...b,pos:[p.x,p.y,p.z],size:[b.size[0]-.02,.024,.001]},warning);
      }
    });
    kit.draw(g,metal,true);
  }
  const bulb = lampMap(), walls = [0,1,2,3].map(i=>perimeter(i,g,random,metal,bulb));
  // Solid shadow proxy remains in place when a near wall is hidden for an exterior camera.
  const proxy = new Kit();
  for (const s of sides) {
    proxy.place((HX+.2)*s,0,1.4,.4,2*HY+.8,2.8,black);
    proxy.place(0,(HY+.2)*s,1.4,2*HX,.4,2.8,black);
  }
  proxy.draw(g,new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false}),true);
  return {update(camera:THREE.Camera) {
    // The shallow haze hangs over the district. Preserve contrast looking straight down in map view.
    fog.near = Math.max(9,camera.position.y+1);
    fog.far = fog.near+38;
    for (const wall of walls) wall(camera.position);
  }};
}

// Larger inland freight apron for the capacity study. The same 3D set pieces
// have the dimensions used for path planning and for the inner solver.
export function buildDistrict(renderer:THREE.WebGLRenderer,scene:THREE.Scene,world:THREE.Group,blocks:Obstacle[],half=50){
  const rnd=randomSource(),wear=wearMap(rnd),metal=weathered(wear),kit=new Kit();
  scene.background=new THREE.Color(0xa7b4ba);
  const fog=scene.fog=new THREE.Fog(0xa7b4ba,12,84);
  const sun=new THREE.DirectionalLight(0xffdbaf,4.16),sky=new THREE.HemisphereLight(0xd2eaff,0x8e8578,1.64);
  const rim=new THREE.DirectionalLight(0xc9e4ff,1.15);rim.position.set(9,2,4);
  sun.position.set(-24,26,-14);sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-21,right:21,bottom:-19,top:19,near:1,far:90});sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(1536,1536);sun.shadow.bias=-.00019;sun.shadow.normalBias=.02;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  scene.add(sun,sun.target,sky,rim);
  const g=canvas(2048,2048);
  g.fillStyle='#424742';g.fillRect(0,0,2048,2048);
  for(let i=0;i<8;i++)for(let j=0;j<8;j++){
    const v=Math.floor(99+rnd()*15);
    g.fillStyle='rgb('+[v,v+5,v+4]+')';g.fillRect(i*256+1,j*256+1,254,254);
    g.strokeStyle='#24252133';g.beginPath();let x=i*256,y=j*256+rnd()*256;g.moveTo(x,y);
    for(let k=0;k<17;k++){x+=rnd()*8;y+=rnd()*12-6;g.lineTo(x,y)}g.stroke();
  }
  for(const x of [120,1920]){
    g.fillStyle='#efd48095';g.fillRect(x,0,8,2048);
    g.fillStyle='#eee9d38f';for(let i=0;i<16;i++)g.fillRect(x+(x<1000?15:-57),128*i,45,5);
    g.fillStyle='#303437aa';g.fillRect(x+30,0,15,2048);
    g.fillStyle='#0e1418bb';for(let i=0;i<256;i++)g.fillRect(x+31,i*8,13,5);
  }
  g.fillStyle='#f4f0d3b0';g.font='900 116px Helvetica';if(!clean)g.fillText('Q  12',234,1880);
  for(let i=0;i<17000;i++){g.fillStyle=i%3?'#1418170c':'#93837037';g.fillRect(rnd()*2048,rnd()*2048,rnd()*15,1+rnd()*4)}
  const floorMap=mapFrom(g);floorMap.wrapS=floorMap.wrapT=THREE.RepeatWrapping;floorMap.repeat.set(half/10,half/10);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(2*half,2*half),weathered(wear,floorMap));
  floor.receiveShadow=true;world.add(floor);
  for(const block of blocks)freight(kit,world,block);
  kit.draw(world,metal,true);
  const walls:THREE.Group[]=[];
  for(let side=0;side<4;side++){
    const g=new THREE.Group(),k=new Kit();world.add(g);
    g.rotation.z=Math.PI*side/2;walls.push(g);
    k.place(0,half+.2,1.5,2*half+.5,.4,3,0x7c8581);
    k.place(0,half+.1,2.68,2*half+.5,.4,.28,steel);
    for(let i=2-half;i<=half-2;i+=4){
      k.place(i,half,1.58,.26,.47,3.16,steel);
      if(i%16===0){
        k.place(i,half+.2,4.2,.09,.12,8.4,black);
        k.place(i,half+.2,8.2,2.4,.26,.66,steel);
        for(let j=-1;j<=1;j++)k.place(i+j*.8,half,8.2,.69,.18,.48,0xfbdc9e);
      }
    }
    for(let i=2-half;i<=half-2;i+=12){
      const h=6+rnd()*12,y=half+9+rnd()*7;
      k.place(i,y,h/2,11.94,9,h,i%24===0?0x556263:0x455358);
      k.place(i,y,h,12.3,9.6,.34,black);
      k.place(i,y-4.52,h*.75,11.5,.1,1.64,0x304148);
      for(let j=-5;j<=5;j++)k.place(i+j,y-4.6,h*.75,.09,.11,1.76,steel);
      if(rnd()>.53){k.place(i,y,h+1,4.1,3,2,steel);k.place(i+2.7,y,h+3,.64,.65,6,0x553c34)}
    }
    k.draw(g,metal);
  }
  return {update(camera:THREE.Camera){
    const p=camera.position;
    fog.near=Math.max(10,p.y*.96);fog.far=fog.near+Math.max(72,p.y*.8);
    const d=[-p.z,-p.x,p.z,p.x];walls.forEach((g,i)=>g.visible=d[i]<half||p.y>33);
  }};
}
