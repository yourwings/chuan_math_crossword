// Record the blank position along a legal walk from the goal. Re-entering a
// known position erases the loop, so reversing the path always leads home.
export function createPuzzle(size){
 if(![3,4,5].includes(size))throw new RangeError('无效的棋盘大小')
 const tiles=Array.from({length:size*size},(_,i)=>(i+1)%(size*size))
 const route=[],seen=new Map()
 let blank=tiles.length-1
 function record(){
  const key=tiles.join(',')
  if(seen.has(key)){
   const end=seen.get(key)
   while(route.length>end+1)seen.delete(route.pop().key)
  }else{
   seen.set(key,route.length)
   route.push({key,blank})
  }
 }
 function adjacent(i){
  return Number.isInteger(i)&&i>=0&&i<tiles.length&&
   Math.abs(Math.floor(blank/size)-Math.floor(i/size))+Math.abs(blank%size-i%size)===1
 }
 function move(i){
  if(!adjacent(i))return false
  tiles[blank]=tiles[i]
  tiles[i]=0
  blank=i
  record()
  return true
 }
 record()
 for(let step=0;step<size*size*(size-1);step++){
  const previous=route.at(-2)?.blank
  const choices=[blank-1,blank+1,blank-size,blank+size].filter(i=>i!==previous&&adjacent(i))
  move(choices[Math.floor(Math.random()*choices.length)])
 }
 if(route.length===1)move(blank-1)
 return {tiles,move,solved:()=>route.length===1,hint:()=>route.at(-2)?.blank}
}
