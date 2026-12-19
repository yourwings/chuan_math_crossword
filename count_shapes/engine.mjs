// Model one polygon per answer, including every larger composite figure.
function squares(mask){
 const shapes=[],n=mask.length
 for(let size=1;size<=n;size++)for(let y=0;y<=n-size;y++)for(let x=0;x<=n-size;x++){
  if(!mask.slice(y,y+size).every(r=>!r.slice(x,x+size).includes('0')))continue
  shapes.push({size,p:[[x,y],[x+size,y],[x+size,y+size],[x,y+size]]})
 }
 return {name:'正方形',shapes,frame:[n,n]}
}
function triangles(n){
 const shapes=[]
 const point=(r,c)=>[c+(n-r)/2,r*.8660254]
 for(let size=1;size<=n;size++)for(let r=0;r<=n-size;r++)for(let c=0;c<=r;c++){
  shapes.push({size,p:[point(r,c),point(r+size,c),point(r+size,c+size)]})
  if(c+size<=r)shapes.push({size,p:[point(r,c),point(r,c+size),point(r+size,c+size)]})
 }
 return {name:'三角形',shapes,frame:[n,n*.8660254]}
}
function fan(n){
 const shapes=[]
 for(let size=1;size<=n;size++)for(let x=0;x<=n-size;x++){
  shapes.push({size,p:[[n/2,0],[x,n*.7],[x+size,n*.7]]})
 }
 return {name:'三角形',shapes,frame:[n,n*.7]}
}
export const levels=[
 fan(2),squares(['11','11']),triangles(2),fan(3),
 squares(['110','111','011']),fan(4),squares(['111','111','111']),triangles(3),
 squares(['0110','1111','1111','0110']),fan(5),triangles(4),
 squares(['1111','1111','1111','1111'])
]

// Each segment is a whole straight stroke. Include intersections in the set
// of vertices, but only count sides covered continuously by one stroke.
const cross=([x,y],[u,v])=>x*v-y*u
const diff=([x,y],[u,v])=>[x-u,y-v]
const key=p=>p.map(v=>Math.round(v*1e7)).join(',')
function diagram(title,segments,name='三角形'){
 const points=new Map()
 const add=p=>points.set(key(p),p)
 for(const [a,b] of segments){
  add(a);add(b)
  for(const [c,d] of segments){
   const u=diff(b,a),v=diff(d,c),w=diff(c,a),det=cross(u,v)
   if(!det)continue
   const s=cross(w,v)/det,t=cross(w,u)/det
   if(s>=0&&s<=1&&t>=0&&t<=1)add([a[0]+s*u[0],a[1]+s*u[1]])
  }
 }
 const vertices=[...points.values()]
 const on=(p,a,b)=>Math.abs(cross(diff(p,a),diff(b,a)))<1e-7&&
  p.every((x,i)=>(x-a[i])*(x-b[i])<1e-7)
 const edge=(a,b)=>segments.some(([x,y])=>on(a,x,y)&&on(b,x,y))
 const shapes=[]
 for(const [i,a] of vertices.entries())for(let j=i+1;j<vertices.length;j++){
  const b=vertices[j]
  if(!edge(a,b))continue
  if(name==='三角形'){
   for(const c of vertices.slice(j+1)){
    const size=Math.abs(cross(diff(b,a),diff(c,a)))
    if(size>1e-7&&edge(b,c)&&edge(c,a))shapes.push({size,p:[a,b,c]})
   }
  }else{
   // Rotate AB counterclockwise. Only emit the square at its first vertex.
   const [x,y]=diff(b,a)
   const turn=([u,v])=>points.get(key([u-y,v+x]))
   const c=turn(b),d=turn(a)
   if(c&&d&&vertices.indexOf(c)>i&&vertices.indexOf(d)>i&&edge(b,c)&&edge(c,d)&&edge(d,a)){
    shapes.push({size:x*x+y*y,p:[a,b,c,d]})
   }
  }
 }
 shapes.sort((a,b)=>a.size-b.size)
 return {name,title,segments,shapes,frame:[0,1].map(i=>Math.max(...vertices.map(p=>p[i])))}
}
const grid=n=>Array.from({length:n+1},(_,i)=>[[[0,i],[n,i]],[[i,0],[i,n]]]).flat()
const diagonal=n=>[[[0,0],[n,n]],[[0,n],[n,0]]]
const diamond=[[[2,0],[4,2]],[[4,2],[2,4]],[[2,4],[0,2]],[[0,2],[2,0]]]
const border=grid(4).filter((_,i)=>i<2||i>=8)
const crossbars=[[[2,0],[2,4]],[[0,2],[4,2]]]
const roof=[[[0,4],[4,4]],[[0,4],[2,0]],[[2,0],[4,4]]]
const ribs=[[[2,0],[1,4]],[[2,0],[2,4]],[[2,0],[3,4]]]
const bars=[[[.5,3],[3.5,3]],[[1,2],[3,2]],[[1.5,1],[2.5,1]]]
const squareDiagram=(title,lines)=>diagram(title,lines,'正方形')
levels.push(
 diagram('对角线',[...border,...diagonal(4)]),
 diagram('屋顶',[...roof,...ribs,bars[1]]),
 squares(['00100','01110','11111','01110','00100']),
 diagram('风车',[...border,...diagonal(4),...crossbars]),
 diagram('双层菱形',[...border,...diamond,...crossbars]),
 squares(['11110','11110','11111','01111','00111']),
 diagram('金字塔',[...roof,...ribs,...bars]),
 squareDiagram('斜方格',[...border,...diamond,...crossbars,...diagonal(4)]),
 triangles(5),fan(8),
 diagram('交叉网',[...grid(3),...diagonal(3)]),
 squares(Array(5).fill('11111')),
 diagram('飞檐',[...roof,...bars,[[0,4],[3,2]],[[4,4],[1,2]]]),
 squareDiagram('窗花',[...grid(4),...diamond]),
 diagram('四角星',[...border,...diamond,...diagonal(4)]),
 diagram('折扇',[...roof,...ribs,...bars,[[0,4],[3,2]]]),
 squareDiagram('重叠方框',[...grid(4),...diagonal(4),...diamond]),
 diagram('双峰',[[[0,4],[6,4]],[[0,4],[2,0]],[[2,0],[6,4]],[[0,4],[4,0]],[[4,0],[6,4]],[[1,2],[5,2]],[[2,0],[2,4]],[[4,0],[4,4]]]),
 triangles(6),
 diagram('六角星',[[[0,1],[6,1]],[[6,1],[3,6]],[[3,6],[0,1]],[[0,5],[6,5]],[[6,5],[3,0]],[[3,0],[0,5]],[[3,0],[3,6]],[[1.2,3],[4.8,3]]]),
 squareDiagram('层层叠叠',[...grid(6),...diagonal(6)]),
 diagram('万花筒',[...border,...diamond,...diagonal(4),...crossbars]),
 diagram('宝塔',[...roof,...ribs,...bars,[[0,4],[3,2]],[[4,4],[1,2]]]),
 diagram('星罗棋布',[...grid(4),...diamond,...diagonal(4)])
)
