/* Seabed and land heights for MapLibre, as 512 px terrarium tiles made in the browser.
   Seabed: NSW Marine LiDAR 2018 (5 m grid, DCCEEW). Its map server only sends coloured pictures, so each colour
   is turned back into a depth with a table calibrated against the server's exact values (colour bands are 0.2 m;
   checked at 37 points near Collers: median difference 0.08 m, 9 in 10 within 0.25 m, worst 0.73 m on a steep edge).
   Everything else (land, and sea deeper or further out than the survey): AWS Terrain Tiles, which are coarse at sea. */
export const NSW='https://mapprod2.environment.nsw.gov.au/arcgis/rest/services/Coastal_Marine/NSW_Marine_Lidar_Bathymetry_Data_2018/MapServer';
export const LANDFORMS='https://mapprod2.environment.nsw.gov.au/arcgis/rest/services/Coastal_Marine/SeabedLandforms/MapServer';
const AWS='https://elevation-tiles-prod.s3.amazonaws.com/terrarium';
const SIZE=512;
export const MAXZ=14;                                   // 512 px at z14 is about 4 m a pixel here, near the survey's 5 m
const COVER={w:149.6,s:-37.6,e:153.9,n:-28.1};         // the survey's extent
// colour of the survey's default renderer -> depth in m (AHD); calibrated 25 Dec 2026 (prototypes/survey/nsw-lidar-colour-lut.json)
const LUT_FLAT=[184,0,0,-0.28,185,0,0,-0.28,186,6,0,-0.54,186,11,0,-0.79,188,19,0,-0.88,188,23,0,-1.13,189,30,0,-1.3,190,32,0,-1.4,191,38,0,-1.71,192,43,0,-1.97,192,46,0,-2.12,194,49,0,-2.29,194,52,0,-2.44,195,57,0,-2.63,196,59,0,-2.82,197,62,0,-3.03,197,66,0,-3.27,198,67,0,-3.4,199,71,0,-3.55,199,72,0,-3.84,201,76,0,-3.98,201,77,0,-4.1,202,80,0,-4.32,203,82,0,-4.52,204,85,0,-4.68,205,89,0,-4.86,206,90,0,-5.1,207,93,0,-5.37,207,94,0,-5.55,208,97,0,-5.72,208,99,0,-5.92,209,102,0,-6.13,211,105,0,-6.31,211,106,0,-6.47,212,109,0,-6.68,212,110,0,-6.89,213,113,2,-7.06,214,115,2,-7.32,215,117,1,-7.5,216,120,0,-7.74,217,121,0,-7.92,218,124,0,-8.11,218,126,0,-8.23,219,128,2,-8.43,219,130,1,-8.64,220,132,1,-8.84,220,133,0,-9,221,136,0,-9.21,222,139,0,-9.44,222,141,0,-9.63,223,143,0,-9.77,224,145,1,-9.96,225,147,2,-10.18,225,148,3,-10.37,226,151,3,-10.56,227,153,3,-10.76,227,154,3,-11,228,157,2,-11.15,228,158,2,-11.34,229,161,4,-11.56,229,163,6,-11.68,229,165,8,-11.92,230,168,9,-12.16,230,169,8,-12.28,231,170,8,-12.52,231,171,7,-12.68,231,173,6,-12.88,232,174,6,-13.17,233,176,5,-13.35,233,177,5,-13.51,233,178,5,-13.71,233,180,6,-13.97,233,181,6,-14.1,234,183,5,-14.37,234,183,6,-14.37,234,185,4,-14.6,234,186,3,-14.92,234,188,3,-15.09,235,190,3,-15.94,235,192,2,-15.94,235,193,2,-15.94,235,195,3,-16.61,236,197,6,-16.61,236,198,7,-16.63,236,200,10,-16.79,236,201,12,-17.09,237,202,13,-17.19,237,204,16,-17.43,237,205,17,-17.63,237,207,15,-17.83,237,208,14,-17.96,237,210,13,-18.2,238,211,12,-18.34,238,212,12,-18.59,238,214,13,-19.18,238,215,14,-19.18,239,216,15,-19.18,239,217,16,-19.37,239,219,14,-19.47,238,220,13,-19.67,239,221,13,-19.97,239,223,12,-20.14,239,224,11,-20.3,240,226,10,-20.47,239,227,9,-20.7,239,229,8,-20.9,239,230,8,-21.12,240,231,9,-21.19,240,233,10,-21.47,240,234,11,-21.73,241,235,12,-21.87,241,236,13,-22.05,241,238,13,-22.27,241,238,14,-22.37,241,240,15,-22.63,241,242,17,-22.82,241,243,18,-23.05,241,244,17,-23.29,241,245,17,-23.47,241,247,19,-23.55,241,248,19,-23.78,241,250,20,-24.01,241,251,20,-24.22,241,252,21,-24.41,242,253,22,-24.52,242,254,23,-24.99,241,253,27,-24.99,238,252,33,-25.37,236,251,37,-25.48,233,249,43,-25.69,230,247,51,-26,228,245,54,-26.12,225,243,62,-26.33,224,242,64,-26.54,221,239,69,-26.68,219,238,72,-26.89,216,236,76,-27.13,213,234,80,-27.29,211,233,82,-27.48,208,231,86,-27.61,206,230,88,-27.82,203,228,92,-28.09,202,226,94,-28.3,198,224,97,-28.47,195,222,100,-28.63,193,220,101,-28.89,189,218,105,-28.99,188,217,107,-29.21,184,215,109,-29.45,183,214,111,-29.61,179,211,114,-29.83,178,211,115,-30.01,174,208,118,-30.19,171,206,121,-30.4,169,205,122,-30.62,166,203,124,-30.74,164,202,126,-31.09,160,199,128,-31.2,158,198,130,-31.37,155,196,132,-31.54,151,194,135,-31.78,149,193,136,-31.93,145,191,138,-32.08,143,190,140,-32.43,139,187,142,-32.58,137,186,143,-32.77,133,184,146,-32.95,131,183,147,-33.1,127,180,149,-33.36,122,178,151,-33.6,120,177,153,-33.69,115,175,155,-34.05,113,174,156,-34.07,108,172,158,-34.3,105,170,160,-34.56,100,168,161,-34.75,95,166,163,-34.79,92,165,164,-34.91,87,163,166,-35.16,83,162,168,-35.46,76,160,169,-35.67,73,159,170,-35.79,66,157,172,-36.09,56,155,174,-36.38,49,154,175,-36.52,38,152,177,-36.81,32,151,178,-36.96,21,148,180,-37.39,16,147,180,-37.53,12,146,181,-37.68,14,145,181,-37.82,19,143,180,-38.11,23,141,179,-38.4,24,140,178,-38.55,25,137,177,-38.98,24,136,177,-39.12,25,134,175,-39.41,26,133,175,-39.56,22,131,174,-39.85,16,129,173,-40.13,13,128,172,-40.28,8,126,171,-40.57,10,124,170,-40.86,14,122,169,-41.15,17,121,169,-41.29,22,119,168,-41.58,25,117,167,-41.87,26,116,166,-42.01,29,114,165,-42.3,32,113,164,-42.45,31,111,163,-42.73,30,110,163,-42.88,26,108,162,-43.17,24,107,161,-43.31,23,105,161,-43.6,24,102,160,-44.03,24,101,159,-44.18,25,99,158,-44.47];
const LUT=new Map(),RAMP=[];
for(let i=0;i<LUT_FLAT.length;i+=4){const k=(LUT_FLAT[i]<<16)|(LUT_FLAT[i+1]<<8)|LUT_FLAT[i+2];LUT.set(k,LUT_FLAT[i+3]);RAMP.push([LUT_FLAT[i],LUT_FLAT[i+1],LUT_FLAT[i+2],LUT_FLAT[i+3]])}
function colourDepth(r,g,b){
  const k=(r<<16)|(g<<8)|b;let d=LUT.get(k);if(d!==undefined)return d;
  let best=1e9;for(const c of RAMP){const e=(c[0]-r)**2+(c[1]-g)**2+(c[2]-b)**2;if(e<best){best=e;d=c[3]}}
  LUT.set(k,d);return d;
}

/* ---------- tile maths ---------- */
const R=20037508.342789244;
export function tileBBox(z,x,y){const s=2*R/2**z;return [-R+x*s,R-(y+1)*s,-R+(x+1)*s,R-y*s]}
const lon2x=(lon,z)=>(lon+180)/360*2**z;
const lat2y=(lat,z)=>{const s=Math.sin(lat*Math.PI/180);return (0.5-Math.log((1+s)/(1-s))/(4*Math.PI))*2**z};
const x2lon=(x,z)=>x/2**z*360-180;
const y2lat=(y,z)=>{const n=Math.PI-2*Math.PI*y/2**z;return 180/Math.PI*Math.atan(Math.sinh(n))};
function tileLL(z,x,y){return {w:x2lon(x,z),e:x2lon(x+1,z),n:y2lat(y,z),s:y2lat(y+1,z)}}
const inCover=b=>b.e>COVER.w&&b.w<COVER.e&&b.n>COVER.s&&b.s<COVER.n;

/* ---------- polite fetching from the survey server: few at a time, short timeouts, retries, cached ---------- */
export const net={inflight:0,queued:0,failed:new Set(),lastError:'',onchange:()=>{}};
const MAXC=3,queue=[];
let cache=null;try{cache=await caches.open('nsw-survey-v1')}catch{}
function pump(){
  while(net.inflight<MAXC&&queue.length){
    const job=queue.shift();if(!job.wanted()){job.reject(new DOMException('dropped','AbortError'));continue}
    net.inflight++;run(job).finally(()=>{net.inflight--;net.queued=queue.length;net.onchange();pump()});
  }
  net.queued=queue.length;net.onchange();
}
async function run(job){
  try{
    if(cache){const hit=await cache.match(job.url);if(hit){job.resolve(await hit.blob());return}}
    // answers normally take 1-3 s; some requests hang for good, so give up on those early and ask again
    for(let i=0;i<8;i++){
      if(!job.wanted())throw new DOMException('dropped','AbortError');
      const c=new AbortController(),t=setTimeout(()=>c.abort(),6000+i*2000);
      try{
        const r=await fetch(job.url,{signal:c.signal,mode:'cors',credentials:'omit'});
        if(!r.ok)throw new Error('HTTP '+r.status);
        const type=r.headers.get('content-type')||'';
        if(job.image&&!type.startsWith('image/'))throw new Error('not an image');
        const blob=await r.blob();clearTimeout(t);
        if(cache&&job.image)cache.put(job.url,new Response(blob,{headers:{'content-type':type}})).catch(()=>{});
        job.resolve(blob);return;
      }catch(e){clearTimeout(t);if(e.name==='AbortError'&&!job.wanted())throw e;net.lastError=(e.name==='AbortError'?'timed out':e.message)+' (try '+(i+1)+')';
        await new Promise(res=>setTimeout(res,300*(i+1)))}
    }
    throw new Error('the survey server did not answer');
  }catch(e){job.reject(e)}
}
export function nswFetch(url,{image=true,wanted=()=>true,front=false}={}){
  return new Promise((resolve,reject)=>{const job={url,image,wanted,resolve,reject};front?queue.unshift(job):queue.push(job);pump()});
}
export async function nswJSON(url){return JSON.parse(await (await nswFetch(url,{image:false,front:true})).text())}

/* ---------- decoding ---------- */
async function pixels(blob,w=SIZE,h=SIZE){
  const bmp=await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'});
  const c=new OffscreenCanvas(w,h),g=c.getContext('2d',{willReadFrequently:true});
  g.drawImage(bmp,0,0,w,h);bmp.close?.();return g.getImageData(0,0,w,h).data;
}
async function awsTile(z,x,y){
  const r=await fetch(`${AWS}/${z}/${x}/${y}.png`,{mode:'cors',credentials:'omit'});if(!r.ok)throw new Error('terrain '+r.status);
  const px=await pixels(await r.blob(),256,256),e=new Float32Array(256*256);
  for(let i=0,o=0;i<e.length;i++,o+=4)e[i]=px[o]*256+px[o+1]+px[o+2]/256-32768;
  return e;
}
async function awsQuarter(z,x,y,out,ox,oy){
  // one 256 px terrarium tile into a quarter of a 512 px grid
  const e=await awsTile(z,x,y);
  for(let j=0;j<256;j++)out.set(e.subarray(j*256,j*256+256),(oy+j)*SIZE+ox);
}
// From zoom 11 the terrain tiles switch to SRTM, which is 0 everywhere at sea (give or take a few cm of noise); their ocean
// depths (ETOPO1, about 1.8 km) stop at zoom 10. So sea pixels within 0.5 m of 0 take a smooth sample of the zoom-10 tile.
const BATHYZ=10,NEAR0=.5;
async function fillSea(z,x,y,elev,kind){
  const f=2**(z-BATHYZ),X=Math.floor(x/f),Y=Math.floor(y/f),b=await awsTile(BATHYZ,X,Y);
  // keep a 2 px margin round land, so beaches at 0 m stay land
  const land=new Uint8Array(SIZE*SIZE);
  for(let j=0;j<SIZE;j++)for(let i=0;i<SIZE;i++)if(elev[j*SIZE+i]>NEAR0)
    for(let dj=-2;dj<=2;dj++)for(let di=-2;di<=2;di++){const jj=j+dj,ii=i+di;if(jj>=0&&jj<SIZE&&ii>=0&&ii<SIZE)land[jj*SIZE+ii]=1}
  for(let j=0;j<SIZE;j++){const gy=((y+(j+.5)/SIZE)/f-Y)*256-.5,y0=Math.max(0,Math.min(254,Math.floor(gy))),ty=Math.max(0,Math.min(1,gy-y0));
    for(let i=0;i<SIZE;i++){const p=j*SIZE+i;if(Math.abs(elev[p])>NEAR0||land[p])continue;
      const gx=((x+(i+.5)/SIZE)/f-X)*256-.5,x0=Math.max(0,Math.min(254,Math.floor(gx))),tx=Math.max(0,Math.min(1,gx-x0)),q=y0*256+x0;
      const v=(b[q]*(1-tx)+b[q+1]*tx)*(1-ty)+(b[q+256]*(1-tx)+b[q+257]*tx)*ty;
      if(v<0){elev[p]=v;kind[p]=2}}}
}

/* ---------- merged tiles: {elev Float32Array, kind Uint8Array} ----------
   kind: 0 = unknown (a gap in the survey, or sea the coarse grid calls 0), 1 = 2018 survey, 2 = coarse sea grid, 3 = land */
export const GAP=0,SURVEY=1,COARSE=2,LAND=3;
const tiles=new Map(),pending=new Map(),LIMIT=90;
const keyOf=(z,x,y)=>z+'/'+x+'/'+y;
export function cachedTile(z,x,y){const t=tiles.get(keyOf(z,x,y));if(t){tiles.delete(keyOf(z,x,y));tiles.set(keyOf(z,x,y),t)}return t}
export function getTile(z,x,y,signal){
  const k=keyOf(z,x,y),hit=cachedTile(z,x,y);if(hit)return Promise.resolve(hit);
  let p=pending.get(k);
  if(!p){p={users:0,promise:null};p.promise=build(z,x,y,()=>p.users>0).finally(()=>pending.delete(k));pending.set(k,p)}
  p.users++;
  signal?.addEventListener('abort',()=>{p.users--});
  return p.promise;
}
async function build(z,x,y,wanted){
  const elev=new Float32Array(SIZE*SIZE),kind=new Uint8Array(SIZE*SIZE);
  const zz=Math.min(15,z+1),f=2**(zz-z);
  await Promise.all([0,1].flatMap(a=>[0,1].map(b=>awsQuarter(zz,x*f+a,y*f+b,elev,a*256,b*256))));
  for(let i=0;i<elev.length;i++){kind[i]=elev[i]>NEAR0?LAND:elev[i]<-NEAR0?COARSE:GAP;if(kind[i]===GAP)elev[i]=0}
  if(zz>BATHYZ)await fillSea(z,x,y,elev,kind);
  let ok=true;
  const ll=tileLL(z,x,y);
  if(z>=9&&inCover(ll)){
    // only ask the survey server when the tile has water near the coast
    let near=false;for(let i=0;i<elev.length;i+=97){const e=elev[i];if(e>-150&&e<60){near=true;break}}
    if(near){
      const url=`${NSW}/export?bbox=${tileBBox(z,x,y).map(v=>v.toFixed(2)).join(',')}&bboxSR=3857&imageSR=3857&size=${SIZE},${SIZE}&format=png32&transparent=true&layers=show:2&f=image`;
      try{
        const px=await pixels(await nswFetch(url,{wanted}));
        for(let i=0,o=0;i<elev.length;i++,o+=4){if(px[o+3]===255){elev[i]=colourDepth(px[o],px[o+1],px[o+2]);kind[i]=SURVEY}}
        net.failed.delete(keyOf(z,x,y));
      }catch(e){if(e.name==='AbortError')throw e;ok=false;net.failed.add(keyOf(z,x,y));console.warn('survey tile',keyOf(z,x,y),e.message,net.lastError);net.onchange()}
    }
  }
  const t={z,x,y,elev,kind,complete:ok,r:12};
  if(z>BATHYZ)markGaps(t);
  if(ok){tiles.set(keyOf(z,x,y),t);while(tiles.size>LIMIT)tiles.delete(tiles.keys().next().value)}
  return t;
}

// The 2 km coarse grid is no use next to the survey: inside the survey's holes it can be 10 m out. So within about 250 m
// of any survey pixel, sea without survey data is a gap (no colour, no readout); further out the coarse grid stands.
function sat(t){
  const W=SIZE+1,sum=new Float64Array(W*W),cnt=new Uint32Array(W*W),{kind,elev}=t;
  for(let j=0;j<SIZE;j++){let rs=0,rc=0;for(let i=0;i<SIZE;i++){const p=j*SIZE+i;if(kind[p]===SURVEY){rs+=elev[p];rc++}
    const q=(j+1)*W+i+1;sum[q]=sum[q-W]+rs;cnt[q]=cnt[q-W]+rc}}
  const box=(a,i,j,r)=>{const x0=Math.max(0,i-r),x1=Math.min(SIZE,i+r+1),y0=Math.max(0,j-r),y1=Math.min(SIZE,j+r+1);return a[y1*W+x1]-a[y0*W+x1]-a[y1*W+x0]+a[y0*W+x0]};
  return {n:(i,j,r)=>box(cnt,i,j,r),s:(i,j,r)=>box(sum,i,j,r)};
}
function markGaps(t){
  const ll=tileLL(t.z,t.x,t.y),mpp=40075016*Math.cos((ll.n+ll.s)/2*Math.PI/180)/(2**t.z*SIZE);
  t.r=Math.max(12,Math.min(96,Math.round(250/mpp)));
  const A=sat(t),{kind}=t;
  for(let j=0;j<SIZE;j++)for(let i=0;i<SIZE;i++){const p=j*SIZE+i;if(kind[p]===COARSE&&A.n(i,j,t.r)>0)kind[p]=GAP}
}

/* ---------- encoding for MapLibre ---------- */
// variants: v = true heights (depth colours); hs = relief shading; t = 3D.
// Shading and 3D stretch the shallow seabed (×3, ×4) where reefs and bars are only a metre or two high, and leave deep water
// and land nearer true scale. The stretch is continuous, so there is no step at the survey's edge.
const stretch=(k,to)=>e=>e>=-to?e*k:-to*k+(e+to);
export const VARIANT={v:e=>e,hs:e=>e<0?stretch(3,30)(e):e*.4,t:e=>e<0?stretch(4,50)(e):e};
function smooth(t){
  // the survey's 0.2 m colour steps would show as terraces in the shading: a light 3x3 blur over survey pixels only
  const {elev,kind}=t,out=new Float32Array(elev);
  for(let j=1;j<SIZE-1;j++)for(let i=1;i<SIZE-1;i++){const p=j*SIZE+i;if(kind[p]!==SURVEY)continue;let s=0,n=0;
    for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){const q=p+dj*SIZE+di;if(kind[q]===SURVEY){s+=elev[q];n++}}out[p]=s/n}
  return out;
}
// For shading and 3D only: just outside the survey (and in its gaps), ease the coarse sea grid towards the nearby survey
// depths over about 12 px, so the join doesn't show as a wall. Colours and readouts keep the true values.
// Gaps take the survey depths at their edges, carried smoothly inwards (a pull-push fill), then ease to the coarse grid
// where the survey runs out. Before, a big hole kept the coarse grid's value (often 10 m too shallow there) and stood up
// as a raised block in 3D; an average over wide areas was no better, as it pulled in the shallow nearshore seabed.
function pullPush(src,kind){
  // level 0 is the tile; each level halves it. v = depth, w = how much survey stands behind it (0..1)
  const lv=[];let n=SIZE,v=new Float32Array(n*n),w=new Float32Array(n*n);
  for(let p=0;p<n*n;p++)if(kind[p]===SURVEY){v[p]=src[p];w[p]=1}
  lv.push({n,v,w});
  while(n>1){const m=n>>1,V=new Float32Array(m*m),W=new Float32Array(m*m);
    for(let j=0;j<m;j++)for(let i=0;i<m;i++){let s=0,t=0;
      for(let dj=0;dj<2;dj++)for(let di=0;di<2;di++){const q=(2*j+dj)*n+2*i+di;s+=v[q]*w[q];t+=w[q]}
      const o=j*m+i;if(t>0){V[o]=s/t;W[o]=Math.min(1,t)}}
    n=m;v=V;w=W;lv.push({n,v,w})}
  if(!(lv.at(-1).w[0]>0))return null;
  for(let k=lv.length-2;k>=0;k--){const f=lv[k],c=lv[k+1];
    for(let j=0;j<f.n;j++)for(let i=0;i<f.n;i++){const o=j*f.n+i;if(f.w[o]>=1)continue;
      // bilinear sample of the coarser level at this pixel's centre
      const x=Math.max(0,Math.min(c.n-1,(i+.5)/2-.5)),y=Math.max(0,Math.min(c.n-1,(j+.5)/2-.5)),x0=Math.floor(x),y0=Math.floor(y),
        x1=Math.min(c.n-1,x0+1),y1=Math.min(c.n-1,y0+1),tx=x-x0,ty=y-y0;
      const cv=(c.v[y0*c.n+x0]*(1-tx)+c.v[y0*c.n+x1]*tx)*(1-ty)+(c.v[y1*c.n+x0]*(1-tx)+c.v[y1*c.n+x1]*tx)*ty;
      f.v[o]=f.w[o]*f.v[o]+(1-f.w[o])*cv;f.w[o]=1}}
  return lv[0].v;
}
function feather(t,src){
  // gaps (within r of the survey): the survey carried in. Coarse sea within 2r of the survey: eased from that towards
  // the coarse grid, so the hand-over happens out where the coarse grid is believed, without a wall
  const {kind}=t,r=t.r,R=2*r,AREA=(2*R+1)**2,A=sat({kind,elev:src}),out=new Float32Array(src);
  let F;   // the pull-push fill, made only if the tile needs it
  for(let j=0;j<SIZE;j++)for(let i=0;i<SIZE;i++){const p=j*SIZE+i;if(kind[p]===SURVEY||kind[p]===LAND)continue;
    const n=A.n(i,j,R);if(!n)continue;
    if(F===undefined)F=pullPush(src,kind);
    if(!F)continue;
    if(kind[p]===GAP){out[p]=Math.min(-.1,F[p]);continue}
    const w=Math.min(1,n/(AREA*.08)),s=w*w*(3-2*w);
    out[p]=Math.min(-.1,s*F[p]+(1-s)*src[p])}
  return out;
}
const encoded=new Map();
export async function encode(t,variant){
  const k=variant+':'+keyOf(t.z,t.x,t.y);if(encoded.has(k))return encoded.get(k);
  const f=VARIANT[variant],src=variant==='v'?t.elev:feather(t,smooth(t)),img=new ImageData(SIZE,SIZE),d=img.data;
  const gap=variant==='v'?t.kind:null;
  for(let i=0,o=0;i<src.length;i++,o+=4){const e=gap&&gap[i]===GAP?0.5:f(src[i]),v=Math.max(0,Math.min(65535.99,e+32768));
    d[o]=v>>8;d[o+1]=(v|0)&255;d[o+2]=((v-Math.floor(v))*256)|0;d[o+3]=255}
  const c=new OffscreenCanvas(SIZE,SIZE);c.getContext('2d').putImageData(img,0,0);
  const buf=await (await c.convertToBlob({type:'image/png'})).arrayBuffer();
  if(t.complete){encoded.set(k,buf);while(encoded.size>120)encoded.delete(encoded.keys().next().value)}
  return buf;
}
// MapLibre protocol: seabed://<variant>/<z>/<x>/<y>
export async function demProtocol(params,abort){
  const [variant,z,x,y]=params.url.split('://')[1].split('?')[0].split('/');
  const t=await getTile(+z,+x,+y,abort?.signal);
  return {data:(await encode(t,variant)).slice(0)};
}

/* ---------- gaps: hatched, so a hole in the survey can't be mistaken for land or shallow water ---------- */
// The depth layer leaves gaps transparent, and the base map's sea grey is close to its land colour, so a big hole
// offshore read as an island. Diagonal salmon lines (the cross-section chart's gap colour), lined up across tiles.
export const GAP_HATCH='rgba(226,132,116,.62)';
const encodedGap=new Map();
let EMPTY=null;   // one transparent pixel, for tiles with no gaps
const emptyPng=async()=>EMPTY??=await (async()=>{const c=new OffscreenCanvas(1,1);c.getContext('2d');return (await c.convertToBlob({type:'image/png'})).arrayBuffer()})();
export async function gapProtocol(params,abort){
  const [z,x,y]=params.url.split('://')[1].split('?')[0].split('/').map(Number);
  const k=keyOf(z,x,y);if(encodedGap.has(k))return {data:encodedGap.get(k).slice(0)};
  const t=await getTile(z,x,y,abort?.signal),img=new ImageData(SIZE,SIZE),d=img.data,P=9;
  let any=false;
  for(let j=0;j<SIZE;j++)for(let i=0;i<SIZE;i++){const p=j*SIZE+i;if(t.kind[p]!==GAP)continue;any=true;
    const m=(x*SIZE+i+y*SIZE+j)%P;if(m<2){const o=p*4;d[o]=226;d[o+1]=132;d[o+2]=116;d[o+3]=m===0?158:90}}
  let buf;
  if(any){const c=new OffscreenCanvas(SIZE,SIZE);c.getContext('2d').putImageData(img,0,0);buf=await (await c.convertToBlob({type:'image/png'})).arrayBuffer()}
  else buf=await emptyPng();
  if(t.complete){encodedGap.set(k,buf);while(encodedGap.size>120)encodedGap.delete(encodedGap.keys().next().value)}
  return {data:buf.slice(0)};
}

/* ---------- recoloured overlays from the same servers: contours and seabed type ---------- */
const LF_IN=[[0,132,168],[190,232,255],[137,68,68],[255,255,190],[205,137,102],[230,0,0]];
export const LF=[ // name, colour on this map, alpha
  ['Depressions and channels, rugose','#3f6f99',.8],['Depressions and channels, smooth','#9cc1dc',.8],
  ['Peaks','#a2513a',.85],['Plains (mostly sand)','#efe2bd',.55],['Reefs','#dd9563',.8],['Scarps','#6e2f25',.9]];
const LF_RGB=LF.map(([,h,a])=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16),a]);
export async function overlayProtocol(params,abort){
  const [kind,z,x,y]=params.url.split('://')[1].split('?')[0].split('/');
  const bb=tileBBox(+z,+x,+y).map(v=>v.toFixed(2)).join(',');
  const url=kind==='iso'
    ?`${NSW}/export?bbox=${bb}&bboxSR=3857&imageSR=3857&size=${SIZE},${SIZE}&format=png32&transparent=true&layers=show:0&f=image`
    :`${LANDFORMS}/export?bbox=${bb}&bboxSR=3857&imageSR=3857&size=${SIZE},${SIZE}&format=png32&transparent=true&layers=show:0&f=image`;
  let alive=true;abort?.signal?.addEventListener('abort',()=>{alive=false});
  const px=await pixels(await nswFetch(url,{wanted:()=>alive}));
  const img=new ImageData(SIZE,SIZE),d=img.data;
  for(let o=0;o<px.length;o+=4){const a=px[o+3];if(!a)continue;
    if(kind==='iso'){d[o]=255;d[o+1]=255;d[o+2]=255;d[o+3]=a}
    else{let best=1e9,bi=0;for(let i=0;i<6;i++){const c=LF_IN[i],e=(c[0]-px[o])**2+(c[1]-px[o+1])**2+(c[2]-px[o+2])**2;if(e<best){best=e;bi=i}}
      const c=LF_RGB[bi];d[o]=c[0];d[o+1]=c[1];d[o+2]=c[2];d[o+3]=a*c[3]}}
  const c=new OffscreenCanvas(SIZE,SIZE);c.getContext('2d').putImageData(img,0,0);
  return {data:await (await c.convertToBlob({type:'image/png'})).arrayBuffer()};
}

/* ---------- reading heights back ---------- */
// from tiles already loaded: the most detailed one that covers the point
export function sampleCached(lon,lat,zmax=MAXZ){
  for(let z=zmax;z>=3;z--){const fx=lon2x(lon,z),fy=lat2y(lat,z),x=Math.floor(fx),y=Math.floor(fy),t=cachedTile(z,x,y);
    if(t){const i=Math.min(SIZE-1,Math.floor((fx-x)*SIZE)),j=Math.min(SIZE-1,Math.floor((fy-y)*SIZE)),p=j*SIZE+i,k=t.kind[p];return {elev:k===GAP?null:t.elev[p],survey:k===SURVEY,kind:k,z}}}
  return null;
}
// along a line, loading tiles as needed (a zoom where the line spans a few tiles)
export async function sampleLine(a,b,n=240){
  const lat0=(a[1]+b[1])/2,k=111320*Math.cos(lat0*Math.PI/180),len=Math.hypot((b[0]-a[0])*k,(b[1]-a[1])*111320);
  const z=Math.max(9,Math.min(MAXZ,Math.floor(Math.log2(3*40075016*Math.cos(lat0*Math.PI/180)/Math.max(len,1)))));
  const pts=[];for(let i=0;i<=n;i++){const t=i/n;pts.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,t*len])}
  const need=new Set(pts.map(([lon,lat])=>Math.floor(lon2x(lon,z))+'/'+Math.floor(lat2y(lat,z))));
  await Promise.all([...need].map(s=>{const [x,y]=s.split('/').map(Number);return getTile(z,x,y)}));
  return {len,z,pts:pts.map(([lon,lat,d])=>{const fx=lon2x(lon,z),fy=lat2y(lat,z),x=Math.floor(fx),y=Math.floor(fy),t=cachedTile(z,x,y)||null;
    if(!t)return {d,elev:null,survey:false,kind:GAP};const p=Math.min(SIZE-1,Math.floor((fy-y)*SIZE))*SIZE+Math.min(SIZE-1,Math.floor((fx-x)*SIZE)),k=t.kind[p];
    return {d,elev:k===GAP?null:t.elev[p],survey:k===SURVEY,kind:k,lon,lat}})};
}
// exact values from the servers for one point
export async function identify(lon,lat){
  const q=`geometry=${lon},${lat}&geometryType=esriGeometryPoint&sr=4326&tolerance=0&mapExtent=${lon-.01},${lat-.01},${lon+.01},${lat+.01}&imageDisplay=400,400,96&returnGeometry=false&f=json`;
  const [d,l]=await Promise.allSettled([nswJSON(`${NSW}/identify?${q}&layers=all:2`),nswJSON(`${LANDFORMS}/identify?${q}&layers=all:0`)]);
  const v=d.status==='fulfilled'?d.value.results?.[0]?.attributes?.['Pixel Value']:undefined;
  const a=l.status==='fulfilled'?l.value.results?.[0]?.attributes:null;
  return {depth:v==null||v==='NoData'?null:+v,depthOk:d.status==='fulfilled',landform:a?(a.LANDFORM||a.Landform||null):null,landformOk:l.status==='fulfilled'};
}
