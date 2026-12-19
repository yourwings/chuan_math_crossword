// Each line contains an operand, an operator, an operand and a result.
// Horizontal and vertical equations address the SAME cells in the 5×5 grid.
export const lines=[[0,1,2,4],[10,11,12,14],[20,21,22,24],[0,5,10,20],[2,7,12,22],[4,9,14,24]]
export const ops=['+','−','×','÷']
export const limits=[10,20,100,100,300,1000]
export const blankCount=d=>Math.min(6,3+d)
export const operators=d=>ops.slice(0,[1,2,3,4,4,4][d])
export const isOp=i=>lines.some(line=>line[1]===i)
export function calc(a,op,b){
 if(op==='+')return a+b
 if(op==='−'&&a>=b)return a-b
 if(op==='×')return a*b
 if(op==='÷'&&b!==0&&a%b===0)return a/b
 return NaN
}
export function check(line,values){
 const [a,op,b,c]=line.map(i=>values[i])
 if([a,op,b,c].includes(null))return null
 return calc(a,op,b)===c
}
export function deduction(values,d){
 for(const line of lines){
  const missing=line.filter(i=>values[i]===null)
  if(missing.length!==1)continue
  const i=missing[0],test=values.slice()
  const options=isOp(i)?operators(d):Array.from({length:limits[d]+1},(_,v)=>v)
  const fits=options.filter(v=>{test[i]=v;return check(line,test)})
  if(fits.length===1)return {line,i,v:fits[0]}
 }
}
const pick=arr=>arr[Math.floor(Math.random()*arr.length)]
const range=(a,b)=>a+Math.floor(Math.random()*(b-a+1))
// For larger grids use identities whose shared corner is guaranteed to match.
// Reversing a multiplication row makes division exact without rounding.
function large(d){
 const matrix=[]
 if(d===4){
  // (cx × dy) ÷ (c × d) = x × y
  const c=range(2,5),b=range(2,4),x=range(3,5)
  const y=range(Math.max(2,Math.ceil(101/(c*b*x))),Math.floor(300/(c*b*x)))
  matrix.push([c*x,'×',b*y,c*b*x*y],['÷',null,'÷','÷'],[c,'×',b,c*b],[x,'×',y,x*y])
 }else{
  // (m+1)(m−1) = m²−1. The first column is a difference, the second a sum.
  const m=range(3,6),a=range(2,5),b=range(Math.ceil(301/(m*m*a)),Math.floor(1000/(m*m*a)))
  matrix.push([m*m*a*b,'÷',m*b,m*a],['−',null,'+','−'],[a*b,'÷',b,a],[(m*m-1)*a*b,'÷',(m+1)*b,(m-1)*a])
 }
 const board=Array(25).fill(null),transpose=Math.random()<.5
 const axis=[0,1,2,4]
 matrix.forEach((row,i)=>row.forEach((value,j)=>{
  board[transpose?axis[j]*5+axis[i]:axis[i]*5+axis[j]]=value
 }))
 return board
}

function full(d,attempts=400){
 const values=Array(25).fill(null)
 const choices=operators(d)
 const limit=limits[d]
 const valid=n=>n>=1&&n<=limit
 // Complete the first two rows and columns, then find operations that
 // agree on the shared bottom-right result.
 for(let attempt=0;attempt<attempts;attempt++){
  for(const i of [0,2,10,12])values[i]=range(d>1?2:1,[4,8,9,9][d])
  let ok=true
  for(const [a,op,b,c] of [lines[0],lines[1],lines[3],lines[4]]){
   const allowed=choices.filter(s=>valid(calc(values[a],s,values[b])))
   values[op]=pick(allowed)
   values[c]=calc(values[a],values[op],values[b])
   if(!valid(values[c])){ok=false;break}
  }
  if(!ok)continue
  const pairs=[]
  for(const x of choices)for(const y of choices){
   const result=calc(values[20],x,values[22])
   if(!valid(result)||result!==calc(values[4],y,values[14]))continue
   const symbols=[values[1],values[11],values[5],values[7],x,y]
   if(!symbols.includes(choices.at(-1))||d===3&&!symbols.includes('×'))continue
   if(new Set([values[0],values[2],values[10],values[12],result]).size<3)continue
   pairs.push([x,y,result])
  }
  if(pairs.length){
   ;[values[21],values[9],values[24]]=pick(pairs)
   return values
  }
 }
 // Bounded fallback for unusual random sources.
 const seed=[
  [1,2,3,4,'+','+','+','+','+','+'],
  [5,2,3,1,'−','−','+','+','−','+'],
  [2,3,2,4,'×','×','×','×','×','×'],
  [9,3,6,2,'÷','÷','×','×','÷','×']
 ][d]
 ;[values[0],values[2],values[10],values[12],values[1],values[11],values[5],values[7],values[21],values[9]]=seed
 for(const [a,op,b,c] of [lines[0],lines[1],lines[3],lines[4],lines[2]])values[c]=calc(values[a],values[op],values[b])
 return values
}
function unambiguous(line,values,d){
 const test=values.slice()
 return operators(d).filter(op=>{test[line[1]]=op;return check(line,test)}).length===1
}


// Hide one cell at a time only if its value is forced by an untouched line.
// Reverse the removal order to get a valid sequence of deductions.
export function generate(d){
 if(!Number.isInteger(d)||!limits[d])throw new RangeError('无效的算术格难度')
 if(d>=4){
  const answer=large(d),values=answer.slice()
  // Each removal has one complete line left. Reverse to get a chain of 6 deductions.
  const masks=d===4?[[1,0,10,12,22,9],[5,0,2,12,14,21]]:[[1,0,10,12,22,24],[5,0,2,12,14,24]]
  const mask=pick(masks.filter(m=>m.filter(isOp).every(i=>unambiguous(lines.find(l=>l[1]===i),answer,d))))
  for(const i of mask)values[i]=null
  return {answer,values,blanks:mask.reverse()}
 }
 for(let attempt=0;attempt<24;attempt++){
  const answer=full(d,attempt===23?0:400)
  const values=answer.slice(),blanks=[]
  const unique=lines.filter(l=>unambiguous(l,answer,d))
  for(let step=0;step<3+d;step++){
   const complete=lines.filter(l=>l.every(i=>values[i]!==null))
   const digits=[...new Set(complete.flat().filter(i=>!isOp(i)))]
   const signs=complete.filter(l=>unique.includes(l)).map(l=>l[1])
   // Last attempt uses a known soluble layout, even with a constant RNG.
   let cell
   if(attempt===23){
    const safe=[0,2,4,...lines.slice(1,3).map(l=>l[1]),1]
    cell=safe[step]
   }else{
    const useSign=d>0 && signs.length && (step>=3||step===0&&d===3||step>0&&Math.random()<d/6)
    cell=pick(useSign?signs:digits)
   }
   if(cell===undefined)break
   values[cell]=null
   blanks.unshift(cell)
  }
  if(blanks.length===3+d)return {answer,values,blanks}
 }
}

export function validDraft(state,d){
 if(!state||state.d!==d||!limits[d]||!Number.isInteger(d))return false
 const {puzzle,history,draft,elapsed,timed}=state
 const {answer,values,blanks}=puzzle??{}
 const board=a=>Array.isArray(a)&&a.length===25
 if(!board(answer)||!board(values)||!Array.isArray(blanks)||blanks.length!==blankCount(d)||new Set(blanks).size!==blanks.length)return false
 const cells=new Set(lines.flat())
 const legal=(i,v)=>isOp(i)?operators(d).includes(v):Number.isInteger(v)&&v>=0&&v<=limits[d]
 if(!blanks.every(i=>cells.has(i))||!lines.every(l=>check(l,answer)))return false
 if(!answer.every((v,i)=>(cells.has(i)?legal(i,v):v===null)&&values[i]===(blanks.includes(i)?null:v)))return false
 const copy=values.slice()
 for(const _ of blanks){
  const step=deduction(copy,d)
  if(!step||step.v!==answer[step.i])return false
  copy[step.i]=step.v
 }
 const validStep=s=>s&&blanks.includes(s.selected)&&board(s.values)&&s.values.every((v,i)=>blanks.includes(i)?v===null||legal(i,v):v===values[i])
 return validStep(state)&&!lines.every(l=>check(l,state.values))&&Array.isArray(history)&&history.length<=30&&history.every(validStep)
  &&typeof timed==='boolean'&&Number.isSafeInteger(elapsed)&&elapsed>=0&&typeof draft==='string'
  &&(draft===''||!isOp(state.selected)&&/^\d{1,4}$/.test(draft)&&Number(draft)<=limits[d])
}
