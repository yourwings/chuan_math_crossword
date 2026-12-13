import { network as beijing } from './data/beijing-network.mjs';
import { network as chengdu } from './data/chengdu-network.mjs';
import { cityName, selectedCity, showCity } from './city.mjs';
import { findRoute, pointAlong } from './route_geometry.mjs';
const NS='http://www.w3.org/2000/svg';
function svg(tag,attrs={}) { const el=document.createElementNS(NS,tag); for(const [k,v] of Object.entries(attrs)) el.setAttribute(k,v); return el; }
export function createRouteMap(city = selectedCity) {
  const network = city === 'chengdu' ? chengdu : beijing;
  const name = cityName(city);
  showCity(city);
  document.querySelector('.map-kicker').textContent = city.toUpperCase() + ' METRO';
  document.querySelector('.map-panel').setAttribute('aria-label', name + '地铁线路图');
  document.querySelector('.map-note-data').textContent = ' · ' + network.retrieved + ' 数据快照。' + network.note;
  const host=document.getElementById('network-map');
  if (!host) return null;
  const canvas=svg('svg', {role:'img','aria-label':name+'地铁线网，可缩放和拖动查看'});
  const base=svg('g'),labels=svg('g',{class:'map-labels'}),overlay=svg('g'),selectionLayer=svg('g',{'data-layer':'selection'});
  canvas.append(base,labels,overlay,selectionLayer);host.replaceChildren(canvas);
  const stationMap=new Map();
  for(const line of network.lines) {
    base.append(svg('polyline',{points:line.points.map(p=>p.join(',')).join(' '),fill:'none',stroke:line.color,'stroke-width':6,'stroke-linejoin':'round','stroke-linecap':'round'}));
    for(const station of line.stations) {
      const existing=stationMap.get(station.name);
      if (!existing || station.transfer) stationMap.set(station.name,station);
    }
  }
  const occupied = [];
  for(const station of [...stationMap.values()].sort((a,b)=>Number(b.transfer)-Number(a.transfer))) {
    const [x,y]=station.point;
    const dot=svg('circle',{cx:x,cy:y,r:station.transfer?7:4,fill:'white',stroke:station.transfer?'#344658':'#8f9baa','stroke-width':2});
    const title=svg('title'); title.textContent=station.name;dot.append(title);base.append(dot);
    const width=station.name.length*19;
    const candidates=[[x+12,y-12],[x+12,y+24],[x-width-12,y-12],[x-width-12,y+24]];
    const position=candidates.find(([tx,ty])=>!occupied.some(([ox,oy,ow])=>tx<ox+ow+5&&tx+width+5>ox&&ty-21<oy+5&&ty+5>oy-21));
    if(position) {
      occupied.push([...position,width]);
      const text=svg('text',{x:position[0],y:position[1],class:station.transfer?'transfer-label':'station-label'});text.textContent=station.name;labels.append(text);
    }
  }
  const points=network.lines.flatMap(l=>l.points),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const full=[Math.min(...xs)-80,Math.min(...ys)-80,Math.max(...xs)-Math.min(...xs)+160,Math.max(...ys)-Math.min(...ys)+160];
  let view=[...full], current=null, frame=null, resolveAnimation=null, lastMovement=null, drag=null, previewState=null;
  const visible=()=>matchMedia('(min-width: 768px)').matches;
  const setView=v=>{ view=v;canvas.setAttribute('viewBox',v.join(' '));canvas.classList.toggle('map-detail',v[2]<1800); };
  const fit=pts=>{
    const x=pts.map(p=>p[0]),y=pts.map(p=>p[1]);
    let w=Math.max(850,Math.max(...x)-Math.min(...x)+260),h=Math.max(620,Math.max(...y)-Math.min(...y)+220);
    const ratio=host.clientWidth/host.clientHeight;
    if(Number.isFinite(ratio)&&ratio>0) { if(w/h>ratio)h=w/ratio;else w=h*ratio; }
    setView([(Math.max(...x)+Math.min(...x)-w)/2,(Math.max(...y)+Math.min(...y)-h)/2,w,h]);
  };
  const pin=(point,name,color='#174bbb')=>{
    const group=svg('g'),[x,y]=point;
    group.append(svg('circle',{cx:x,cy:y,r:13,fill:color,stroke:'white','stroke-width':5}));
    const text=svg('text',{x:x+20,y:y-22,class:'map-endpoint'});text.textContent=name;group.append(text);overlay.append(group);return group;
  };
  function cancel() { if(frame!==null) cancelAnimationFrame(frame);frame=null; if(resolveAnimation) resolveAnimation();resolveAnimation=null; }
  function locate(name,reset=false) {
    clearPreview(false);
    cancel(); current=name; lastMovement=null; overlay.replaceChildren();
    const station=stationMap.get(name);if(station) {pin(station.point,name);if(reset && visible()) fit([station.point]);}
    document.getElementById('route-caption').textContent=`当前位置 · ${name}`;
  }
  function animate(movement) {
    clearPreview(false);
    cancel();lastMovement=movement;current=movement.to;
    const route=findRoute(network,movement);
    overlay.replaceChildren();
    if(!route) {locate(movement.to);document.getElementById('route-caption').textContent='此段暂无线网数据';return null;}
    const {points}=route,mode=movement.mode;
    const color=mode==='metro'?(route.line?.color || '#2460c4'):mode==='taxi'?'#b47b13':'#6d59ba';
    const d=points.map((p,i)=>`${i?'L':'M'}${p.join(',')}`).join(' ');
    overlay.append(svg('path',{d,fill:'none',stroke:'white','stroke-width':17,'stroke-linejoin':'round'}));
    const path=svg('path',{d,fill:'none',stroke:color,'stroke-width':10,'stroke-linejoin':'round'});
    if(mode!=='metro')path.setAttribute('stroke-dasharray','18 12');overlay.append(path);
    pin(points[0],movement.from,'#66778c');pin(points.at(-1),movement.to,color);
    const marker=svg('g',{'data-vehicle':mode,role:'img','aria-label':{metro:'地铁',taxi:'出租车',bus:'公交车'}[mode]});
    const vehicle=svg('g');
    vehicle.append(svg('circle',{r:22,fill:'#fff',stroke:color,'stroke-width':3}));
    const icon=svg('text',{x:0,y:1,'text-anchor':'middle','dominant-baseline':'central','font-size':30});
    icon.textContent={metro:'🚇',taxi:'🚕',bus:'🚌'}[mode];
    vehicle.append(icon);marker.append(vehicle);overlay.append(marker);
    const caption=`${mode==='metro'?route.line.name:mode==='taxi'?'出租车 · 跨站示意':'公交 · 回退示意'}：${movement.from} → ${movement.to}`;
    document.getElementById('route-caption').textContent=caption;
    if(visible())fit(points);
    const setMarker=p=>{
      marker.setAttribute('transform',`translate(${p.join(' ')})`);
      const scale=Math.max(view[2]/(host.clientWidth||700),view[3]/(host.clientHeight||400));
      vehicle.setAttribute('transform',`scale(${scale})`);
    };
    if(!visible() || matchMedia('(prefers-reduced-motion: reduce)').matches) {setMarker(points.at(-1));return null;}
    setMarker(points[0]);
    return new Promise(resolve=>{
      resolveAnimation=resolve;let start;
      const tick=time=>{
        start??=time; const progress=Math.min(1,(time-start)/1500);
        setMarker(pointAlong(points,progress));
        if(progress<1)frame=requestAnimationFrame(tick);else {frame=null;resolveAnimation=null;resolve();}
      };frame=requestAnimationFrame(tick);
    });
  }
  function clearPreview(restore=true) {
    selectionLayer.replaceChildren();
    if(previewState && restore) {
      setView(previewState.view);
      document.getElementById('route-caption').textContent=previewState.caption;
    }
    previewState=null;
  }
  function preview(name) {
    const station=stationMap.get(name);
    if(!station)return;
    // 预览只改变地图视角，不改变当前位置、出牌状态或最后一段路线。
    if(!previewState) previewState={view:[...view],caption:document.getElementById('route-caption').textContent};
    cancel();selectionLayer.replaceChildren();
    const [x,y]=station.point;
    selectionLayer.append(svg('circle',{cx:x,cy:y,r:24,fill:'#fff2bf',stroke:'#c5790c','stroke-width':5,'stroke-dasharray':'7 4'}));
    const label=svg('text',{x:x+30,y:y-28,class:'map-endpoint'});label.textContent=`已选 · ${name}`;selectionLayer.append(label);
    const origin=stationMap.get(current);
    if(visible())fit(origin?[origin.point,station.point]:[station.point]);
    document.getElementById('route-caption').textContent=`已选 ${name} · 当前仍在 ${current}（确认出牌后移动）`;
  }
  const zoom=factor=>{const w=Math.max(400,Math.min(full[2]*1.4,view[2]*factor)),ratio=w/view[2];setView([view[0]+view[2]*(1-ratio)/2,view[1]+view[3]*(1-ratio)/2,w,view[3]*ratio]);};
  document.getElementById('map-zoom-in').onclick=()=>zoom(.7);
  document.getElementById('map-zoom-out').onclick=()=>zoom(1.4);
  document.getElementById('map-overview').onclick=()=>setView([...full]);
  document.getElementById('map-locate').onclick=()=>{const p=stationMap.get(current)?.point;if(p)fit([p]);};
  document.getElementById('map-replay').onclick=()=>{if(lastMovement && frame===null)animate(lastMovement);};
  canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,view:[...view]};canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(!drag)return;const rect=canvas.getBoundingClientRect(),scale=Math.max(view[2]/rect.width,view[3]/rect.height);setView([drag.view[0]-(e.clientX-drag.x)*scale,drag.view[1]-(e.clientY-drag.y)*scale,view[2],view[3]]);});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>{drag=null;});
  canvas.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();zoom(e.deltaY>0?1.1:.9);},{passive:false});
  setView(full);
  const colors = Object.fromEntries(network.lines.map(line => [line.id, line.color]));
  return {city,colors,locate,animate,cancel,preview,clearPreview};
}
