// 修改牌组时递增版本，避免用新配方结算上一版存档。
export const edition=2
export const wild='万能牌'
export const english={
 面粉:'Flour',黄油:'Butter',巧克力:'Chocolate',鸡蛋:'Egg',米:'Rice',牛奶:'Milk',水果:'Fruit',奶油:'Cream',
 [wild]:'Wild'
}
export const ingredients=Object.keys(english).filter(name=>name!==wild)
export const recipes=[
 ['甜甜圈','Donut',12,{面粉:1,牛奶:1,黄油:1,鸡蛋:1},'donut'],
 ['冰皮月饼','Snow Skin Mooncake',9,{面粉:1,水果:1,米:1},'moon'],
 ['草莓冰淇淋','Strawberry Ice Cream',6,{奶油:1,水果:1},'ice'],
 ['苹果酥','Apple Crisp',6,{面粉:1,水果:1},'apple'],
 ['布朗尼','Brownie',15,{面粉:1,黄油:1,鸡蛋:1,巧克力:2},'brownie'],
 ['黑森林蛋糕','Black Forest Cake',17,{面粉:1,奶油:1,黄油:1,鸡蛋:1,水果:1,巧克力:1},'forest'],
 ['芒果糯米饭','Mango Sticky Rice',12,{牛奶:1,水果:1,米:2},'mango'],
 ['奶油麻薯','Cream Mochi',9,{牛奶:1,奶油:1,米:1},'mochi'],
 ['大福','Daifuku',7,{牛奶:1,米:1},'daifuku'],
 ['马克龙','Macaron',7,{黄油:1,鸡蛋:1},'macaron'],
 ['巧克力粥','Chocolate Porridge',9,{米:2,巧克力:1},'porridge'],
 ['巧克力圣代','Chocolate Sundae',7,{奶油:1,巧克力:1},'sundae'],
 ['巧克力慕斯','Chocolate Mousse',10,{奶油:1,鸡蛋:1,巧克力:1},'mousse'],
 ['姜饼','Gingerbread',9,{面粉:1,黄油:1,鸡蛋:1},'ginger'],
 ['意式冰淇淋','Gelato',14,{牛奶:2,奶油:1,水果:2},'gelato'],
 ['巧克力布丁','Chocolate Pudding',12,{牛奶:1,奶油:1,鸡蛋:1,巧克力:1},'pudding'],
 ['奶昔','Milkshake',9,{牛奶:2,奶油:1},'shake'],
 ['巧克力曲奇','Chocolate Chip Cookie',9,{面粉:1,黄油:1,巧克力:1},'chip'],
 ['红丝绒蛋糕','Red Velvet Cake',10,{面粉:1,奶油:1,黄油:1},'velvet'],
 ['菠萝冰沙','Pineapple Slush',7,{牛奶:1,水果:1},'slush'],
 ['香蕉卷','Banana Roll',10,{水果:2,米:1},'banana'],
 ['蓝莓派','Blueberry Pie',10,{面粉:1,黄油:1,水果:1},'pie'],
 ['米糕','Rice Cake',9,{鸡蛋:1,米:2},'riceCake'],
 ['巧克力富奇','Chocolate Fudge',6,{黄油:1,巧克力:1},'fudge'],
 ['蛋挞','Egg Tart',12,{面粉:1,牛奶:1,鸡蛋:2},'tart']
].map(([name,en,score,cost,art],id)=>({id,name,en,score,cost,art}))
