// 在线路折线上投影站点，保留弯折点；环线选择较短弧段。
const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
export function project(point, points) {
  let best = null, offset = 0;
  for (let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], length=distance(a,b);
    if (!length) continue;
    const t=Math.max(0,Math.min(1,((point[0]-a[0])*(b[0]-a[0])+(point[1]-a[1])*(b[1]-a[1]))/length**2));
    const p=[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
    const error=distance(p,point);
    if (!best || error<best.error) best={point:p,offset:offset+t*length,error};
    offset+=length;
  }
  return best;
}
export function routeOnLine(line, from, to) {
  const source=line.stations.find(s=>s.name===from), target=line.stations.find(s=>s.name===to);
  if (!source || !target) return null;
  const points=line.points.map(p=>[...p]);
  if (line.loop && distance(points[0],points.at(-1))>0) points.push(points[0]);
  const a=project(source.point,points), b=project(target.point,points);
  if (!a || !b) return null;
  let length=0;
  const nodes=points.map((p,i)=>({point:p,offset:i ? (length+=distance(points[i-1],p)) : 0}));
  const lo=Math.min(a.offset,b.offset),hi=Math.max(a.offset,b.offset);
  let route=[a.point,...nodes.filter(n=>n.offset>lo&&n.offset<hi).map(n=>n.point),b.point];
  if (a.offset>b.offset) route=[a.point,...route.slice(1,-1).reverse(),b.point];
  let cost=hi-lo;
  if (line.loop && length-cost<cost) {
    const wrap=[b.offset>a.offset?b.point:a.point,...nodes.filter(n=>n.offset>hi).map(n=>n.point),...nodes.filter(n=>n.offset<lo).map(n=>n.point),b.offset>a.offset?a.point:b.point];
    route=a.offset<b.offset?wrap.reverse():wrap; cost=length-cost;
  }
  return {points:route,length:cost,line};
}
export function findRoute(network, movement) {
  const from=network.lines.flatMap(l=>l.stations).find(s=>s.name===movement.from);
  const to=network.lines.flatMap(l=>l.stations).find(s=>s.name===movement.to);
  if (!from || !to) return null;
  if (movement.mode !== 'metro') return {points:[from.point,to.point],length:distance(from.point,to.point),line:null};
  return network.lines.filter(l=>movement.lines.includes(l.id)).map(l=>routeOnLine(l,movement.from,movement.to)).filter(Boolean).sort((a,b)=>a.length-b.length)[0] || null;
}
export function pointAlong(points, progress) {
  const lengths=points.slice(1).map((p,i)=>distance(points[i],p));
  let remaining=lengths.reduce((a,b)=>a+b,0)*progress;
  for (let i=0;i<lengths.length;i++) {
    if (remaining<=lengths[i] && lengths[i]>0) {
      const t=remaining/lengths[i]; return [points[i][0]+t*(points[i+1][0]-points[i][0]),points[i][1]+t*(points[i+1][1]-points[i][1])];
    }
    remaining-=lengths[i];
  }
  return points.at(-1);
}
