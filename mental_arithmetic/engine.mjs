export const types=[
 ['add_sub_10','10 以内加减'],['add_sub_20','20 以内加减'],['add_sub_100','100 以内加减'],
 ['mul_single','九九乘法'],['add_sub_mul_div_20','20 以内四则'],['all_100','100 以内四则'],
 ['missing','100 以内填空'],['mixed','两步混合运算'],['brackets','带括号的运算'],
 ['add_sub_1000','1000 以内加减'],['multi','两位数乘除'],['advanced','1000 以内三步运算']
]
const rand=(a,b)=>a+Math.floor(Math.random()*(b-a+1))
function basic(max,op,rand){
 if(op==='×'||op==='÷'){
  const a=rand(2,Math.min(9,Math.floor(max/2))),b=rand(2,Math.min(10,Math.floor(max/a)))
  return op==='×'?[a,op,b,a*b]:[a*b,op,b,a]
 }
 const a=rand(1,max-1),b=rand(1,max-a)
 return op==='−'?[a+b,op,b,a]:[a,'+',b,a+b]
}
function one(type,index,rand){
 const op='+−×÷'[index%4]
 const sign=index%2?'−':'+'
 const factor=['mixed','brackets','advanced','multi'].includes(type)?rand(2,9):null
 if(type==='mixed'){
  const a=rand(2,9),b=rand(1,Math.min(a*factor,100-a*factor))
  if(index%4===0)return [b+' + '+a+' × '+factor,b+a*factor]
  if(index%4===3)return [(b+a*factor)+' − '+a+' × '+factor,b]
  return [a+' × '+factor+' '+sign+' '+b,a*factor+(sign==='+'?b:-b)]
 }
 if(type==='brackets'||type==='advanced'){
  const big=type==='advanced'
  const a=rand(2,big?Math.floor(910/factor):9),b=rand(1,a-1)
  const group=sign==='+'?'('+b+' + '+(a-b)+')':'('+(a+b)+' − '+b+')'
  const n=rand(1,90)
  if(index%4>=2)return [a*factor+' ÷ '+group+(big?' + '+n:''),factor+(big?n:0)]
  return [group+' × '+factor+(big?' + '+n:''),a*factor+(big?n:0)]
 }
 if(type==='mul_single') {const a=rand(1,9),b=rand(1,9);return [a+' × '+b,a*b]}
 if(type==='multi'){
  const a=rand(11,99)
  return index%2?[a*factor+' ÷ '+factor,a]:[a+' × '+factor,a*factor]
 }
 const simple=type.startsWith('add_sub_')&&!type.includes('mul')
 const [a,s,b,c]=basic(Number(type.split('_').at(-1))||100,simple?sign:op,rand)
 if(type==='missing')return rand(0,1)?['□ '+s+' '+b+' = '+c,a]:[a+' '+s+' □ = '+c,b]
 return [a+' '+s+' '+b,c]
}
export function generate(type,count){
 if(!types.some(([id])=>id===type)||!Number.isInteger(count)||count<5||count>50)return []
 const seen=new Set(),result=[]
 const offset=rand(0,3)
 for(let i=0;i<count;i++){
  // Keep the operation mix even if random draws keep returning a duplicate.
  // Fallback walks the choices in order, varying the first operand fastest.
  let item
  for(let attempt=-25;attempt<5000;attempt++){
   let seed=attempt
   const pick=(min,max)=>{
    const width=max-min+1,value=min+seed%width
    seed=Math.floor(seed/width)
    return value
   }
   item=one(type,i+offset,attempt<0?rand:pick)
   if(!seen.has(item[0]))break
  }
  if(seen.has(item[0]))throw new Error('口算题库不足')
  seen.add(item[0]);result.push(item)
 }
 return result
}
