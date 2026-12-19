import {shuffled} from '../shared/util.mjs'
export const levels={
 easy:{count:10,prices:[1,10],budget:[20,50]},
 medium:{count:15,prices:[5,20],budget:[50,100]},
 hard:{count:20,prices:[10,50],budget:[100,200]}
}
const goods='🍎苹果 🍌香蕉 🍊橙子 🍉西瓜 🍓草莓 🍇葡萄 🍑桃子 🍐梨 🍍菠萝 🍒樱桃 🍅西红柿 🥒黄瓜 🥕胡萝卜 🥔土豆 🧅洋葱 🥬白菜 🍆茄子 🫑青椒 🥦西兰花 🥗生菜 🥤可乐 🧃果汁 💧矿泉水 🥛牛奶 ☕咖啡 🍵茶 🧋奶茶 🥛豆浆 🥛酸奶 🥥椰汁 🍪饼干 🍟薯条 🍫巧克力 🍬糖果 🍿爆米花 🥜花生 🍦冰淇淋 🍰蛋糕 🍞面包 🍮布丁 🧴洗发水 🧼肥皂 🪥牙刷 🧻纸巾 🧺洗衣液 🧽海绵 🧻卫生纸 🧹扫帚 🧤手套 🫧洗手液 ✏️铅笔 🖊️钢笔 🖍️蜡笔 📏尺子 📒笔记本 🖌️毛笔 ✂️剪刀 📎回形针 📁文件夹 🧮算盘'.split(' ').map(str=>{
 const [,emoji,name]=str.match(/^(.+?)([一-龥]+)$/u)
 return {emoji,name}
})
const inRange=(x,[a,b])=>Number.isInteger(x)&&x>=a&&x<=b
const random=([a,b])=>a+Math.floor(Math.random()*(b-a+1))
export function create(level){
 const {count,prices,budget}=levels[level]
 return {level,budget:random(budget),products:shuffled(goods).slice(0,count).map(item=>({...item,price:random(prices)})),cart:Array(count).fill(0),paid:false}
}
export function totals(shop){
 const total=shop.cart.reduce((sum,n,i)=>sum+n*shop.products[i].price,0)
 return {total,left:shop.budget-total,items:shop.cart.reduce((a,b)=>a+b,0),kinds:shop.cart.filter(Boolean).length}
}
export function valid(shop){
 if(!shop||!Object.hasOwn(levels,shop.level)||shop.paid!==false)return false
 const {count,prices,budget}=levels[shop.level]
 if(!inRange(shop.budget,budget)||!Array.isArray(shop.products)||!Array.isArray(shop.cart)||shop.products.length!==count||shop.cart.length!==count)return false
 if(!shop.products.every(p=>p&&inRange(p.price,prices)&&goods.some(g=>g.name===p.name&&g.emoji===p.emoji)))return false
 return new Set(shop.products.map(p=>p.name)).size===count&&shop.cart.every(n=>inRange(n,[0,shop.budget]))&&totals(shop).left>=0
}
export function change(shop,i,delta){
 if(shop.paid||!inRange(i,[0,shop.cart.length-1])||!Number.isSafeInteger(delta)||!delta)return false
 const n=shop.cart[i]+delta
 if(n<0||delta*shop.products[i].price>totals(shop).left)return false
 shop.cart[i]=n
 return true
}
export function pay(shop){
 if(!valid(shop)||!totals(shop).items)return null
 shop.paid=true
 return totals(shop)
}
