/* Low-poly street furniture and vehicles for the SUMO replay.
 * Map axes are east, south and height. Distances use intersection.js drawing units.
 * One static triangle batch, then instanced vehicles and lamps per frame. */
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
  const rgb = n => [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];

  // Negative paint marks surfaces tinted by each vehicle's waiting time.
  const PAINT = -1;
  class Mesh {
    constructor() {
      this.data = [];
      this.turn = 0;
    }

    face(points, color, brightness = 1) {
      const [r, g, b] = rgb(color === PAINT ? 0xffffff : color);
      const c = Math.cos(this.turn), s = Math.sin(this.turn);
      const vertex = ([x,y,z]) => this.data.push(c*x-s*y, s*x+c*y, z,
        r*brightness, g*brightness, b*brightness, color === PAINT ? 1 : 0);
      for (let i = 2; i < points.length; i++) {
        vertex(points[0]); vertex(points[i-1]); vertex(points[i]);
      }
    }

    // Join two polygon rings. Subtle directional shading keeps silhouettes readable.
    join(low, high, color) {
      low.forEach((p, i) => {
        const j = (i+1) % low.length, q = low[j];
        const a = Math.atan2(q[1]-p[1], q[0]-p[0]) + this.turn;
        this.face([p,q,high[j],high[i]], color, .79 + .13*Math.cos(a + .75));
      });
    }

    box(x, y, z, w, d, h, color, roof = color) {
      const ring = t => [[x-w/2,y-d/2,t],[x+w/2,y-d/2,t],[x+w/2,y+d/2,t],[x-w/2,y+d/2,t]];
      if (h) this.join(ring(z),ring(z+h),color);
      this.face(ring(z+h),roof);
    }

    circle(x,y,z,r,d=r,count=10) {
      return Array.from({length:count}, (_,i) => {
        const a = i*TAU/count;
        return [x+r*Math.cos(a),y+d*Math.sin(a),z];
      });
    }
  }

  function streets() {
    const m = new Mesh();
    const box = m.box.bind(m);
    const lawn = 0xa3c775, curb = 0xd4d6ca, road = 0x464e58, white = 0xfaf9e9;
    const steel = 0x35424a;
    function tree(x,y,h,r) {
      // A flattened canopy shadow, then a trunk and faceted crown.
      m.face(m.circle(x+h*.24,y+h*.16,1.09,r*1.18,r*.93),0x799f58);
      m.face(m.circle(x,y,1.11,2.6,2),0x638746);
      box(x,y,1,1.9,1.9,h,0x805637);
      const a = m.circle(x,y,h*.58,r*.59,r*.56,7);
      const b = m.circle(x,y,h,r,r*.94,7);
      const c = m.circle(x-.8,y-.6,h+r*.67,r*.67,r*.68,7);
      m.join(a,b,0x47804a);
      m.join(b,c,0x70ad4b);
      for (let i=0;i<7;i++) m.face([c[i],c[(i+1)%7],[x-1.4,y-.8,h+r]],0x94c954,1-i*.023);
    }

    function bench(x,y) {
      for (const dx of [-4,4]) box(x+dx,y,1,1,3.5,2,steel);
      for (let i=0;i<3;i++) box(x,y-1.3+i*1.35,3,12,1.13,.55,0xb37543);
      box(x,y+1.8,3,12,.6,2.7,0xcb8752);
    }

    function building(x,y,w,d,h,accent) {
      box(x+3,y+4,1.14,w+6,d+5,0,0x82a25b);
      box(x,y,1,w,d,h,0xe9e7df,0xf5f1e9);
      for (let z=4;z<h-3;z+=9) {
        for(let offset=-w/2+5;offset<w/2-2;offset+=7) {
          box(x+offset,y-d/2,z,5.5,.35,5,0x568197);
          box(x+offset,y+d/2,z,5.5,.35,5,0x6a8996);
        }
        for(let offset=-d/2+5;offset<d/2-2;offset+=7) {
          box(x-w/2,y+offset,z,.35,5.5,5,0x7197a5);
          box(x+w/2,y+offset,z,.35,5.5,5,0x698690);
        }
      }
      box(x,y,h-2,w+1.6,d+1.6,2.5,accent);
      box(x,y,h+1.1,w-4,d-4,0,0xc3c9c7);
      box(x+6,y+4,h+1.2,10,7,2.5,0xf2f3ef);
      for(let i=0;i<4;i++) box(x+3+i*2,y+4,h+3.8,1.2,5,0,0x7e8888);
      box(x,y-d/2-2,10,w-3,5,1,accent);
    }

    box(0,0,-.3,2400,2400,0,lawn);
    box(0,0,0,2000,38,0,road);
    box(0,0,.01,38,2000,0,road);
    // Repeat one corner and one approach around the centre.
    for (let i=0;i<4;i++) {
      m.turn=i*Math.PI/2;
      m.face([[18,18,.03],[34,18,.03],[18,34,.03]],road);
      box(0,-62,.08,1.1,40,0,white);
      for(let k=89;k<820;k+=17) box(0,-k,.08,1.06,8,0,white);
      for(const side of [-1,1]) box(side*18.1,-420,.09,.65,778,0,white);
      box(9.5,-42,.09,18.8,1.5,0,white);
      for(let k=-16;k<18;k+=4) box(k,-33.5,.09,2.35,9,0,0xf1f0e6);
      for(const k of [88,194]) {
        box(9.5,-k-1,.09,1.65,9,0,white);
        m.face([[5.6,-k+2,.09],[13.4,-k+2,.09],[9.5,-k+8,.09]],white);
      }

      // Bevel the pavement corner and keep the crossing free.
      const corner = z => [[19,32,z],[32,19,z],[620,19,z],[620,620,z],[19,620,z]];
      m.join(corner(0),corner(.88),0xb6bbba);
      m.face(corner(.88),curb);
      box(330,330,.88,592,592,.15,lawn);
      for(let k=34;k<425;k+=8) {
        for(const u of [0,1]) {
          box(u?19.9:k,u?k:19.9,.89,u?1.8:4,u?4:1.8,.15,0x383f41);
          box(u?19.9:k+4,u?k+4:19.9,.89,u?1.8:4,u?4:1.8,.15,white);
        }
        box(k+2,27,.9,.16,12,0,0xbcc0b9);
        box(27,k+2,.9,12,.16,0,0xbcc0b9);
      }
      // Signal at the left kerb for northbound traffic.
      box(44,25,.91,3.5,3.5,1.3,steel);
      box(44,25,2,1.35,1.35,13,steel);
      box(44,25,14,4.3,4.3,10,0x243038);
      box(44,25,24,4.8,4.8,.65,steel);
      // Pedestrian paths, hedges, benches, trees and low-rise shops.
      box(95,103,1.05,122,8,0,0xe7ddbb);
      box(106,142,1.05,8,216,0,0xe7ddbb);
      box(66,37,1.1,35,5,3.6,0x528546,0x70ad4b);
      box(37,70,1.1,5,26,3.6,0x528546,0x70ad4b);
      bench(76,46);
      bench(92,112);
      tree(47,48,12,8);
      tree(49,90,15,10);
      tree(92,55,13,9);
      if (i%2===0) {
        // Shallow reflecting pool with a stone rim.
        box(73,76,1.1,30,23,1.1,0xe9e5d9);
        box(73,76,2.25,27,20,0,0x62bdc9);
        for (let k=0;k<4;k++) box(65+4*k,71+(k*7)%11,2.3,4,.55,0,0xa6e4e1);
      } else {
        tree(68,69,17,11);
        tree(85,84,13,8);
      }
      for (let n=0;n<6;n++) {
        const k=123+n*48;
        tree(k,45,11+(n%3)*2,8);
        tree(46,k,14,9);
        if (n%2===0) {
          box(k,28,1,1,1,17,steel);
          box(k,25,18,1,7,.9,steel);
          box(k,21,17.5,2,4,1.5,0xe4e5d9);
        }
      }
      const accent = [0xd06646,0x397d93,0xe6ac49,0x507e81][i];
      building(144,76,49,34,19+i%2*9,accent);
      building(78,154,33,59,21,accent);
      building(169,166,79,67,33,0x90a1a6);
      // Planted paths give the wider camera positions a sense of scale.
      for (let k=0;k<9;k++) {
        const d = 162+k*34;
        tree(214+(k%3)*6,d,12+k%4,9);
        if(k!==2) tree(d,216+(k%2)*8,13,9);
        tree(278+k*16,265+(k*47)%136,14,10);
      }
      box(244,266,1.05,7,300,0,0xe6ddbb);
      box(335,244,1.06,180,7,0,0xe6ddbb);
      for(let k=202;k<430;k+=65) {
        building(k,88,47,53,22,0x8599aa);
        building(89,k+20,52,42,20,accent);
      }
    }
    return m.data;
  }

  // Each model fits inside an eleven-unit queue slot, including its bumpers.
  // The vehicle types are illustrative. SUMO supplies counts and movements.
  const bodyStyles = ['sedan','suv','coupe','pickup','hatch','van','taxi','truck'];
  const fleet = [0,1,0,2,3,4,5,1,6,4,0,7,2,1,4,3,0,5,1,2];
  const paints = [
    0x18afff, 0xff4138, 0x38e7b3, 0xfffdf1, 0x9f82ff, 0xff8825,
    0x3281ff, 0xc1ed40, 0xff6193, 0x04dce8, 0xffce23, 0xf0f4ff,
  ].map(rgb);
  const taxiYellow = rgb(0xffd018);

  // Use the approach and arrival order so a vehicle retains its appearance
  // as it moves through the queue, turns, or is reconstructed after a seek.
  function appearance(serial) {
    const block = Math.floor(serial / paints.length);
    const index = (serial * 5 + block * 2) % paints.length;
    const style = fleet[(serial * 7 + Math.floor(serial / fleet.length) * 3) % fleet.length];
    return {style, tint:bodyStyles[style]==='taxi' ? taxiYellow : paints[index]};
  }

  function carMesh(type) {
    const m = new Mesh(), box = m.box.bind(m);
    const glass=0x183244, rubber=0x182332, chrome=0xe2edf1;
    const truck=type==='truck', van=type==='van', pickup=type==='pickup';
    const suv=type==='suv', coupe=type==='coupe', hatch=type==='hatch';
    const taxi=type==='taxi';
    const length = truck || van || pickup ? 5.08 : hatch ? 4.46 : 4.93;
    const width = suv || truck || van ? 3.18 : 3;
    const belt = truck || van || suv || pickup ? 3.02 : coupe ? 2.43 : 2.76;
    const top = truck ? 5.45 : van ? 5.9 : suv ? 5.4 : pickup ? 5.1 : coupe ? 3.96 : 4.67;
    const hull = (front,back,w,z,corner=.58) => [
      [back+corner,-w,z],[front-corner,-w,z],[front,-w+corner,z],[front,w-corner,z],
      [front-corner,w,z],[back+corner,w,z],[back,w-corner,z],[back,-w+corner,z]
    ];
    m.face(m.circle(.38,.36,.15,length+.55,width+.64),0x252e38);
    const sill=hull(length-.14,-length+.14,width-.18,.69);
    const waist=hull(length,-length,width,belt);
    m.join(sill,waist,PAINT);
    m.face(waist,PAINT);

    // Cab profiles: short cab and open bed, tapering coupe, upright van or SUV.
    const back = truck ? .84 : pickup ? -1.27 : van || suv || hatch ? -length+.26 : -3.88;
    const front = truck || van ? 4.46 : 3.44;
    const roofBack = back + (coupe ? 1.94 : (van || truck || pickup) ? .18 : suv || hatch ? .52 : 1.16);
    const roofFront = front - (truck ? .56 : van || suv ? 1.1 : coupe ? 2 : 1.58);
    const roofWidth = width - (truck || van ? .3 : .55);
    const roof = hull(roofFront,roofBack,roofWidth,top,.38);
    m.join(hull(front,back,width-.16,belt+.02,.4),roof,glass);
    m.face(roof,PAINT);
    const roofMid=(roofFront+roofBack)/2;
    const axle=length-1.78;
    for (const side of [-1,1]) {
      const y=width*side;
      const divider = van ? 1.5 : suv || hatch ? .24 : -.35;
      if (!pickup && !truck && !coupe) {
        for (const x of (suv || van ? [divider,divider-2.35] : [divider])) {
          m.face([[x-.18,y-.14*side,belt],[x+.18,y-.14*side,belt],
            [x+.18,(roofWidth+.03)*side,top],[x-.18,(roofWidth+.03)*side,top]],rubber);
        }
      }
      box(front-.93,y+.15*side,belt+.15,.66,.61,.45,PAINT);
      box(length-.01,1.76*side,belt-.73,.19,1.25,.68,0xfff9d7);
      box(-length+.01,1.93*side,belt-.72,.19,1.06,.7,0xff3539);
      for (const x of [-axle,axle]) {
        const wheel = (offset,r) => m.circle(0,0,0,r,r,10)
          .map(([u,v])=>[x+u,side*(width+offset),1.13+v]);
        m.join(wheel(-.54,1.12),wheel(.12,1.12),rubber);
        m.face(wheel(.12,1.12),rubber);
        m.face(wheel(.14,.64),chrome);
        m.face(wheel(.16,.28),0x435065);
      }
      if (suv) box(roofMid,side*1.88,top+.03,roofFront-roofBack-.62,.29,.22,rubber);
      if (coupe) {
        box(roofMid,side*.6,top+.03,roofFront-roofBack,.43,0,0xffffff);
        box(4.2,side*.6,belt+.03,1.43,.43,0,0xffffff);
      }
      if (pickup) box(-3.13,side*2.68,belt,3.55,.44,.42,PAINT);
      if (taxi) box(0,side*width,2.04,5.7,.08,.39,rubber);
    }
    if (truck) {
      // High box body and ribbed roll-up door behind the painted cab.
      box(-2.16,0,belt-.15,5.82,6.46,3.95,0xe5eef5,0xf9fcff);
      box(-5.1,0,4.75,.12,5.56,3.24,0xb5c6d3);
      for (let z=3.65;z<6.2;z+=.64) box(-5.18,0,z,.06,5.49,.12,chrome);
      for (const s of [-1,1]) box(-2.16,s*3.25,3.52,5.77,.1,.65,PAINT);
    } else if (pickup) {
      box(-3,0,belt+.05,3.29,4.88,0,0x31404b);
      box(-4.77,0,belt,.37,5.2,.4,PAINT);
      for (let y=-1.8;y<=1.8;y+=.88) box(-3,y,belt+.1,3,.13,0,0x526470);
    } else if (van) {
      box(-2.34,0,belt,4.92,6.09,top-belt+.03,PAINT,0xf9f9f4);
      for (const s of [-1,1]) box(-2.35,s*3.06,3.35,4.88,.08,.35,chrome);
    } else if (taxi) {
      box(-.28,0,top,1.21,2.45,.5,rubber);
      box(-.28,0,top+.5,.97,2.3,.46,0xfff8ca);
    } else if (hatch || suv) {
      box(roofMid,0,top+.04,1.92,2.67,0,glass);
    } else if (coupe) {
      box(-4.33,0,belt+.04,.46,4.98,.37,rubber);
    }
    box(length-.01,0,1.5,.19,2.14,.69,rubber);
    box(-length,0,1.41,.12,1.49,.51,chrome);
    return m.data;
  }

  function lampMesh() {
    const m = new Mesh();
    // Wrap lenses around the post so the active signal is visible at any bearing.
    const ring = (r,z) => m.circle(0,0,z,r,r,12);
    m.join(ring(2.76,-1.15),ring(3.13,0),PAINT);
    m.join(ring(3.13,0),ring(2.76,1.15),PAINT);
    m.face(ring(2.76,1.15),PAINT);
    return m.data;
  }

  function program(gl) {
    const p = gl.createProgram();
    function attach(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(p,shader);
      gl.deleteShader(shader);
    }
    attach(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec3 point;
      layout(location=1) in vec4 paint;
      layout(location=2) in vec3 center;
      layout(location=3) in vec2 heading;
      layout(location=4) in vec3 tint;
      uniform vec4 angles;
      uniform vec2 target;
      uniform vec2 scale;
      out vec3 color;
      void main(){
        vec3 pos = center + vec3(mat2(heading,vec2(-heading.y,heading.x))*point.xy,point.z);
        pos.xy -= target;
        float across = dot(pos.xy,angles.xy);
        float along = dot(pos.xy,vec2(-angles.y,angles.x));
        float up = pos.z*angles.z - along*angles.w;
        float depth = -along*angles.z - pos.z*angles.w;
        gl_Position = vec4(vec2(across,up)*scale,depth/2200.0,1.0);
        color = paint.rgb * mix(vec3(1.),tint,paint.a);
      }`);
    attach(gl.FRAGMENT_SHADER, `#version 300 es
      precision mediump float;
      in vec3 color;
      out vec4 pixel;
      void main(){ pixel=vec4(color,1.); }`);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    return p;
  }

  function batch(gl, geometry) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const attr = (id, size, stride, offset, divisor=0) => {
      gl.enableVertexAttribArray(id);
      gl.vertexAttribPointer(id,size,gl.FLOAT,false,stride*4,offset*4);
      gl.vertexAttribDivisor(id,divisor);
    };
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,geometry,gl.STATIC_DRAW);
    attr(0,3,7,0); attr(1,4,7,3);
    const instances = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,instances);
    attr(2,3,8,0,1); attr(3,2,8,3,1); attr(4,3,8,5,1);
    return (data) => {
      if (!data.length) return;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,instances);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLES,0,geometry.length/7,data.length/8);
    };
  }

  const approaches = ['E','S','W','N'];
  function renderer(canvas, meshes) {
    const gl = canvas.getContext('webgl2',{alpha:false,antialias:true});
    if (!gl) throw Error('WebGL 2 unavailable');
    const p=program(gl);
    gl.enable(gl.DEPTH_TEST);
    const [ground, lights, ...cars] = meshes.map(mesh=>batch(gl,mesh));
    const loc = key=>gl.getUniformLocation(p,key);
    const angles=loc('angles'), target=loc('target'), scale=loc('scale');
    return (view,t,clock,cam,waitColors) => {
      const width=canvas.clientWidth, height=canvas.clientHeight;
      if (!width || !height) return;
      const dpr=Math.min(2,window.devicePixelRatio || 1);
      const w=Math.round(width*dpr), h=Math.round(height*dpr);
      if (canvas.width!==w || canvas.height!==h) {
        canvas.width=w; canvas.height=h;
        gl.viewport(0,0,w,h);
      }
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform4f(angles,Math.cos(cam.yaw),Math.sin(cam.yaw),Math.cos(cam.pitch),Math.sin(cam.pitch));
      gl.uniform2f(target,cam.x,cam.y);
      const k = 2*Math.min(w,h)/cam.span;
      gl.uniform2f(scale,k/w,k/h);
      ground([0,0,0,1,0,1,1,1]);
      const vehicles=cars.map(()=>[]);
      view.forEachVehicle(t,clock,(x,y,ang,color,alpha,serial) => {
        const {style,tint}=appearance(serial);
        const paint=waitColors ? rgb(parseInt(color.slice(1),16)) : tint;
        vehicles[style].push(x-240,y-240,0,Math.cos(ang),Math.sin(ang),...paint);
      });
      cars.forEach((draw,i)=>draw(vehicles[i]));
      const signals=[];
      const phase=view.finished(t)?-1:view.run.phase[view.index(t)];
      approaches.forEach((arm,i)=>{
        const a=i*Math.PI/2,c=Math.cos(a),s=Math.sin(a);
        const color=window.TrafficColors.signalColor(phase,arm);
        const idx=color===window.TrafficColors.go?0:color===window.TrafficColors.amber?1:2;
        for (let j=0;j<3;j++) {
          const lamp=(phase>=0 && j===idx)?[0x1fff78,0xffc128,0xff3039][j]:0x222b34;
          signals.push(44*c-25*s,44*s+25*c,15.9+j*3.1,1,0,...rgb(lamp));
        }
        // Keep the active phase legible even from almost straight above.
        if (cam.pitch>1.22 && phase>=0) {
          const bulb=[0x1fff78,0xffc128,0xff3039][idx];
          signals.push(44*c-25*s,44*s+25*c,24.5,1,0,...rgb(bulb));
        }
      });
      lights(signals);
    };
  }

  const initial = {yaw:.66,pitch:.73,span:142.08,x:0,y:0};
  function mount(views) {
    const toolbar = document.getElementById('camera-tools');
    const panels = document.getElementById('panels');
    const cam = {...initial};
    const paintButton=document.getElementById('wait-colors');
    let waitColors=paintButton.getAttribute('aria-pressed')==='true';
    paintButton.onclick=()=>{
      waitColors=!waitColors;
      paintButton.setAttribute('aria-pressed',String(waitColors));
      refresh();
    };
    const mapButton = document.getElementById('camera-map');
    const orbitButton = document.getElementById('camera-orbit');
    const hint = document.getElementById('camera-hint');
    const items = views.map(view => {
      const frame=view.canvas.parentElement;
      const canvas=document.createElement('canvas');
      canvas.className='street-view';
      canvas.setAttribute('aria-label',view.canvas.getAttribute('aria-label') + ' in 3D. Use arrow keys to orbit, plus and minus to zoom, Home to reset.');
      canvas.tabIndex=0;
      const compass=document.createElement('span');
      compass.className='compass';
      compass.setAttribute('aria-hidden','true');
      compass.innerHTML='<i></i>N';
      const expand=document.createElement('button');
      expand.type='button';
      expand.className='inspect-view';
      expand.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/></svg>';
      frame.append(canvas,compass,expand);
      return {view,canvas,compass,expand,panel:frame.closest('article')};
    });

    let dirty=true, active=true, lastTime, lastCars;
    function refresh() {
      dirty=true;
      // Project the north vector into the screen plane, including camera tilt.
      const theta = Math.atan2(-Math.sin(cam.yaw),Math.cos(cam.yaw)*Math.sin(cam.pitch));
      items.forEach(({compass})=>compass.style.setProperty('--bearing',theta+'rad'));
    }
    function switchMode(on) {
      active=on;
      panels.classList.toggle('in-3d',active);
      toolbar.classList.toggle('in-3d',active);
      orbitButton.setAttribute('aria-pressed',String(active));
      mapButton.setAttribute('aria-pressed',String(!active));
      items.forEach(({view})=>view.canvas.setAttribute('aria-hidden',String(active)));
      refresh();
    }
    function fallback(reason) {
      switchMode(false);
      orbitButton.disabled=true;
      hint.textContent='3D unavailable. Showing the overhead replay.';
      console.warn('Street view unavailable',reason);
    }
    function focus(panel) {
      panels.classList.toggle('inspecting',!!panel);
      items.forEach(item=>{
        const selected=item.panel===panel;
        item.panel.classList.toggle('focused',selected);
        const label=selected?'Show all three intersections':'Expand '+item.panel.getAttribute('aria-label');
        item.expand.title=label;
        item.expand.setAttribute('aria-label',label);
        item.expand.setAttribute('aria-pressed',String(selected));
      });
      refresh();
    }
    function reset() { Object.assign(cam,initial); refresh(); }
    function zoom(ratio) { cam.span=clamp(cam.span*ratio,76,520); refresh(); }
    function orbit(dx,dy) {
      cam.yaw-=dx;
      cam.pitch=clamp(cam.pitch+dy,.34,1.55);
      refresh();
    }
    function pan(dx,dy) {
      const c=Math.cos(cam.yaw), s=Math.sin(cam.yaw);
      const along=dy/Math.sin(cam.pitch);
      cam.x=clamp(cam.x-c*dx+s*along,-240,240);
      cam.y=clamp(cam.y-s*dx-c*along,-240,240);
      refresh();
    }
    function bind(canvas) {
      const pointers=new Map();
      canvas.addEventListener('contextmenu',e=>e.preventDefault());
      canvas.addEventListener('dblclick',reset);
      canvas.addEventListener('pointerdown',e=>{
        if (pointers.size>=2) return;
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId,e);
        canvas.classList.add('dragging');
      });
      canvas.addEventListener('lostpointercapture',e=>{
        pointers.delete(e.pointerId);
        if (!pointers.size) canvas.classList.remove('dragging');
      });
      canvas.addEventListener('pointermove',e=>{
        const prev=pointers.get(e.pointerId);
        if (!prev) return;
        const dx=e.clientX-prev.clientX,dy=e.clientY-prev.clientY;
        const size=Math.min(canvas.clientWidth,canvas.clientHeight);
        const unit=cam.span/size;
        if (pointers.size===2) {
          const other=Array.from(pointers.values()).find(o=>o.pointerId!==e.pointerId);
          const dist=p=>Math.max(1,Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY));
          zoom(dist(prev)/dist(e));
          pan(dx*unit/2,dy*unit/2);
        } else if (e.shiftKey || e.buttons & 6) pan(dx*unit,dy*unit);
        else orbit(dx*4/size,dy*2/size);
        pointers.set(e.pointerId,e);
      });
      canvas.addEventListener('wheel',e=>{
        if (e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        zoom(Math.exp(clamp(e.deltaY*(e.deltaMode?16:1)*.0015,-.35,.35)));
      },{passive:false});
      canvas.addEventListener('keydown',e=>{
        const dx=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft');
        const dy=Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp');
        if (dx || dy) {
          if(e.shiftKey) pan(dx*cam.span*.1,dy*cam.span*.1);
          else orbit(dx*.16,dy*.12);
        } else if (['+','='].includes(e.key)) zoom(.82);
        else if (e.key==='-') zoom(1.22);
        else if (e.key==='Home') reset();
        else return;
        e.preventDefault(); e.stopPropagation();
      });
    }

    toolbar.hidden=false;
    focus(null);
    const observer=new ResizeObserver(refresh);
    items.forEach(item=>{
      item.expand.addEventListener('click',()=>{
        toolbar.style.scrollMarginTop=(document.getElementById('replay').offsetHeight+14)+'px';
        focus(item.panel.classList.contains('focused')?null:item.panel);
        toolbar.scrollIntoView({block:'start',behavior:'instant'});
      });
      bind(item.canvas);
      observer.observe(item.canvas);
    });
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape' && panels.classList.contains('inspecting')) {
        focus(null);
        toolbar.scrollIntoView({block:'start',behavior:'instant'});
      }
    });
    mapButton.onclick=()=>switchMode(false);
    orbitButton.onclick=()=>switchMode(true);
    document.getElementById('camera-reset').onclick=reset;
    document.getElementById('camera-closer').onclick=()=>zoom(.8);
    document.getElementById('camera-farther').onclick=()=>zoom(1.25);
    try {
      const meshes=[streets(),lampMesh(),...bodyStyles.map(carMesh)].map(data=>new Float32Array(data));
      items.forEach(item=>{
        item.paint=renderer(item.canvas,meshes);
        item.canvas.addEventListener('webglcontextlost',()=>fallback('WebGL context lost'));
      });
      switchMode(new URLSearchParams(location.search).get('view')!=='2d');
    } catch (err) { fallback(err); }
    return function draw(t,clock) {
      if (!active) return false;
      if (!dirty && t===lastTime && views[0].cars===lastCars) return true;
      dirty=false; lastTime=t; lastCars=views[0].cars;
      try {
        items.forEach(({view,paint})=>paint(view,t,clock,cam,waitColors));
        return true;
      } catch (err) {
        fallback(err);
        return false;
      }
    };
  }

  window.StreetReplay={mount};
})();
