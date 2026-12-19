import {shuffled} from '../shared/util.mjs'
// Split each 2×2 block into two random horizontal or vertical pairs.
// Reserve a distinct adjacent pair for every two-digit target.
export function generateBoardDigits(){
 const board=Array.from({length:18},()=>Array.from({length:18},()=>Math.floor(Math.random()*10)))
 const pairs=[]
 for(let r=0;r<18;r+=2)for(let c=0;c<18;c+=2){
  if(Math.random()<.5)pairs.push([[r,c],[r+1,c]],[[r,c+1],[r+1,c+1]])
  else pairs.push([[r,c],[r,c+1]],[[r+1,c],[r+1,c+1]])
 }
 shuffled(pairs).slice(0,90).forEach((pair,i)=>{
  if(Math.random()<.5)pair.reverse()
  const [[r,c],[y,x]]=pair
  board[r][c]=Math.floor((i+10)/10)
  board[y][x]=i%10
 })
 return board
}
