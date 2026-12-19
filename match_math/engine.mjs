// Seven-segment digits. Slots 7 and 8 represent the two strokes of "+".
const masks=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg']
const symbols=['−','+']
const groups=['abcdefg','hi','abcdefg','abcdefg']
export const slots=groups.flatMap((group,i)=>[...group].map(s=>i+s))
export function sticks([a,op,b,c]){
 return new Set([masks[a],op==='+'?'hi':'h',masks[b],masks[c]].flatMap((group,i)=>[...group].map(s=>i+s)))
}
export function decode(set){
 const [a,op,b,c]=groups.map((group,i)=>{
  const text=[...group].filter(s=>set.has(i+s)).join('')
  return (i===1?['h','hi']:masks).indexOf(text)
 })
 if([a,op,b,c].includes(-1))return null
 return [a,symbols[op],b,c]
}
export const valid=q=>!!q&&(q[1]==='+'?q[0]+q[2]:q[0]-q[2])===q[3]
export const format=([a,op,b,c])=>a+' '+op+' '+b+' = '+c
// At most 110 true equations. Compare occupancies instead of searching
// through malformed intermediate digits. Each displaced stick moves once.
const targets=[]
for(let a=0;a<10;a++)for(let b=0;b<10;b++)for(const op of symbols){
 const c=op==='+'?a+b:a-b
 if(c>=0&&c<10)targets.push(sticks([a,op,b,c]))
}
export function solutions(set,steps=1){
 const moves=[]
 for(const target of targets){
  if(target.size!==set.size)continue
  const from=[...set].filter(s=>!target.has(s))
  if(from.length!==steps)continue
  const to=[...target].filter(s=>!set.has(s))
  moves.push(from.flatMap((s,i)=>[s,to[i]]))
 }
 return moves
}
export const moveLimit=i=>i<36?1:2
export const levels=[
 '6+2=9','3+3=8','9−7=6','5+1=8','8−1=6','7+1=5','6−4=9','9−5=6',
 '0+3=9','4+6=5','8−3=3','3+5=6','5−3=8','6+3=3','1+6=5','7−8=1',
 '2+3=3','9−6=9','5+3=6','8−6=8',
 '1+5=2','2−4=8','3+8=5','4−7=5','5+4=2','6−5=9','7+6=9','8−2=1',
 '9+6=3','2+9=1','3−9=4','4+9=3','5−8=7','6+7=9','8−7=9','9−6=7',
 '1+3=8','2−3=5','3+6=7','4−7=6','5+6=2','8−3=1','9+7=6','1−6=9',
 '2+9=6','3−8=1','4+7=8','5−2=8','8+9=4','1−8=5','3+7=5','4−9=8',
 '5+3=2','8−7=6','9+3=7','2−5=9','4+6=9','5−4=5','8+3=7','1−9=9'
].map(([a,op,b,,c])=>[+a,op,+b,+c])
