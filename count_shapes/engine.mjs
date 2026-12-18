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
