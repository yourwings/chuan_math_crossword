// Return a new array so generating a round never mutates the bank.
export function shuffled(source){
 const items=[...source]
 for(let i=items.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1))
  ;[items[i],items[j]]=[items[j],items[i]]
 }
 return items
}
export function integer(value,min,max){
 if(!/^\d+$/.test(String(value)))return null
 const n=Number(value)
 return Number.isSafeInteger(n)&&n>=min&&n<=max?n:null
}
