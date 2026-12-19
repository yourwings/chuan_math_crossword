// Small original pastry illustrations shared by the counter and score sheets.
const path=(fill,d)=>`<path fill="${fill}" d="${d}"/>`
const oval=(fill,x,y,w,h=w)=>`<ellipse fill="${fill}" cx="${x}" cy="${y}" rx="${w}" ry="${h}"/>`
const box=(fill,x,y,w,h,r=4)=>`<rect fill="${fill}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`
const place=(art,x,y,k=1,r=0)=>`<g transform="translate(${x} ${y}) rotate(${r}) scale(${k})">${art}</g>`
const svg=(art,size=100)=>`<svg viewBox="0 0 ${size} ${size}" aria-hidden="true">${art}</svg>`
const red='#e94758',pink='#ff9ca7',cream='#fff4d7',gold='#efa545',caramel='#b96334',dark='#653831',brown='#975338',tea='#83ac56',green='#467947',white='#fff'
const berry=path(red,'M-14 1C-16-14 13-16 14-2C15 8 5 20 0 20S-14 9-14 1')+
 path('#f8666c','M-10 1Q-8-10 3-6L-5 12Q-10 8-10 1')+
 path(green,'M0-8Q8-19 12-13L7-8L14-5L2-4L-3 2L-5-5L-14-7L-6-10L-8-16Z')+
 [[-7,1],[5,0],[0,6],[-5,9],[6,9],[0,14]].map(([x,y])=>oval(cream,x,y,1,1.6)).join('')
const swirl=path(cream,'M-16 3C-20-4-11-8-8-9Q-1-12-4-19Q8-18 10-9Q19-5 16 3Q1 10-16 3')+path(white,'M-12-2Q-1-7-3-15Q11-6-12-2')
const food={
 面粉:box('#c77936',11,6,26,7,2)+path('#e4a465','M14 11H34L42 35Q44 44 35 44H12Q4 44 7 34Z')+box(cream,9,19,30,18)+path('#be7737','M24 35L23 23L25 21L26 35M24 31Q14 30 17 24Q23 24 24 31M25 28Q26 21 32 22Q32 28 25 28'),
 鸡蛋:oval('#bf6b3b',25,28,15,17)+path('#f7b45e','M9 28C10 19 16 4 24 4S39 20 39 28C39 46 7 45 9 28')+oval('#ffe5ab',18,18,4,6),
 牛奶:path('#689ecc','M12 13L19 4H32L38 14V44H10V14Z')+box('#effbff',10,14,21,30,1)+box('#80c8ee',10,19,21,20,1)+box(white,17,4,15,4,1)+path(white,'M21 22Q10 35 21 36Q31 35 21 22'),
 黄油:oval('#d9a95b',24,34,22,8)+oval(white,24,31,22,8)+path('#e99521','M7 19L28 24L41 17V29L28 36L7 31Z')+path('#ffcc37','M7 19L28 24V36L7 31Z')+path('#ffeb7d','M7 19L20 11L41 16L28 24Z'),
 水果:place(berry,24,21,1.15,-14),
 巧克力:place(box(dark,-15,-19,30,40,4)+[-12,1].map(x=>[-16,-4,8].map(y=>box('#ad6745',x,y,11,10,2)+box('#814633',x+1,y+2,10,8,2)).join('')).join(''),24,23,1,17),
 米:path('#3a83ad','M4 23H44Q42 43 24 43T4 23')+oval('#9ad9ef',24,23,20,7)+oval('#fff3d5',24,20,19,8)+oval(white,24,16,14,7)+[13,21,30].map(x=>oval('#e9cd92',x,19,2,1)).join(''),
 奶油:oval('#e9bb86',24,36,20,6)+place(swirl,24,32,1.23)+place(swirl,24,21,.88),
 万能牌:oval('#9666cf',24,24,23)+oval('#b487eb',24,22,20)+path('#fff2a3','M24 4L30 17L44 19L34 29L36 43L24 36L11 43L14 29L4 19L18 17Z')+oval(white,24,23,4)
}
export const icon=name=>svg(food[name],48)
export const back=svg(box('#8f4054',8,4,32,41,5)+place(box('#e77a8f',-15,-20,30,40,5)+box('#ffacb6',-12,-17,24,34,3)+place(berry,0,0,.58),25,23,1,12),48)
const plate=oval('#89553d25',50,83,43,10)+oval('#fffdf6',50,79,44,11)+oval('#eec9b5',50,80,36,7)
const layer=(color,y,h,w=35)=>box(color,50-w,y,w*2,h,2)+oval(color,50,y+h,w,8)
const cake=(a,b,c)=>layer(a,61,14)+layer(b,51,12)+layer(a,41,11)+layer(c,34,9)+oval(c,50,34,35,9)+oval('#ffffff42',48,32,28,5)
const pudding=(a,b)=>path(a,'M25 32H75L85 73C86 87 13 87 15 73Z')+path('#fff6','M30 37L24 71L32 74L38 37Z')+oval(b,50,32,25,8)+path(b,'M25 32L23 46Q27 53 31 44Q38 34 40 50Q44 63 49 48L54 38Z')
const drink=(a,b)=>path(dark,'M53 38L70 4H76L58 40Z')+path('#fdf2df','M22 26H78L71 81Q50 91 29 81Z')+path(a,'M26 34H74L68 78Q50 87 32 78Z')+oval(b,50,34,24,7)+path('#fff7','M32 39H39L41 75H36Z')
const cookie=(a,b)=>oval(caramel,48,56,38,30)+oval(a,48,50,38,30)+[[24,46],[35,31],[53,39],[67,57],[39,63],[57,69],[74,40],[42,49]].map(([x,y])=>oval(b,x,y,4,3)).join('')
const scoop=(c,x,y)=>oval(c,x,y,22,20)+oval(c,x-14,y+9,10,7)+oval(c,x+12,y+10,11,7)+oval('#fff5',x-6,y-10,8,4)
const cone=path(gold,'M25 41H75L53 90H47Z')+path(caramel,'M28 48L57 77L55 81L33 59M39 42L63 66L61 69L34 43M71 49L46 74L44 71L72 43M61 43L41 62L39 59L56 42')
const tart=path(caramel,'M10 50H90L78 77Q50 89 22 77Z')+oval(gold,50,51,40,19)+oval('#ffdf84',50,49,33,14)
const square=(c,x,y)=>box(dark,x,y,37,31,5)+box(c,x,y-5,37,24,5)+oval('#fff3',x+16,y,11,2)
const bun=(c,x,y)=>oval('#deaa7b',x,y+3,24,19)+oval(c,x,y,24,19)+oval('#fff7',x-6,y-9,9,4)
const bowl=c=>path('#639cc6','M10 46H90Q86 83 50 83T10 46')+oval('#a2d9ee',50,46,40,15)+oval(c,50,46,36,11)
const pastries={
 donut:oval(caramel,50,56,41,30)+oval(pink,50,49,41,29)+oval(dark,50,49,16,11)+oval('#fff8ee',50,52,14,8)+
  [0,1,2,3,4,5,6,7,8,9].map(i=>place(box(i%2?cream:red,-4,-2,9,4,2),50+29*Math.cos(.63*i),49+19*Math.sin(.63*i),1,50*i)).join(''),
 moon:layer('#bba8d4',46,24)+oval('#efe6ff',50,44,35,23)+Array.from({length:8},(_,i)=>oval('#dfc8f0',50+19*Math.cos(i*Math.PI/4),44+12*Math.sin(i*Math.PI/4),8,6)).join('')+oval(cream,50,44,10,7),
 ice:cone+scoop(pink,50,34)+place(berry,61,20,.66,18),
 apple:tart+[28,41,54,67].map(x=>place(oval(red,0,0,10,17)+oval('#ffe39b',2,1,9,15),x,44,1,32)).join(''),
 brownie:square(brown,13,47)+square(brown,52,48)+square('#9c5137',32,26)+[41,53,60].map(x=>oval(dark,x,x%3*4+27,3)).join(''),
 forest:cake(brown,cream,dark)+[29,50,71].map(x=>place(swirl,x,32,.84)+oval(red,x,16,6)).join(''),
 mango:bun('#fff9de',37,58)+[34,48,62].map(y=>place(box('#e68d19',-23,0,45,15,6)+box('#ffcd45',-23,-3,45,13,6),63,y,1,18)).join(''),
 mochi:bun('#f3bdca',31,60)+bun('#e3f2b8',68,60)+bun(cream,49,36),
 daifuku:bun('#f9e1db',36,50)+bun(white,62,62)+oval('#7e3447',62,62,18,14)+place(berry,62,61,.7),
 macaron:oval('#df6585',50,64,37,18)+oval(cream,50,54,38,13)+oval(pink,50,43,39,21)+oval('#ffd1e1',43,34,19,6),
 porridge:bowl(brown)+[25,36,44,55,61,70].map(x=>oval(cream,x,42+x%9,4,2)).join(''),
 sundae:box('#8dcadc',46,54,8,29)+oval('#8dcadc',50,82,18,4)+scoop(brown,34,35)+scoop(cream,64,32)+place(swirl,51,26)+path('#acdbea','M13 41H87Q78 70 50 70T13 41'),
 mousse:cake('#b6714d','#db966a',dark)+place(food.巧克力,34,4,.75),
 ginger:oval(caramel,50,26,18)+path(caramel,'M38 38L20 31Q7 33 16 46L34 54L22 74Q20 88 36 83L50 66L64 83Q80 88 78 74L66 54L84 46Q93 33 80 31L62 38Z')+
  oval(white,44,23,3)+oval(white,56,23,3)+oval(red,50,47,4)+oval(cream,50,57,4),
 gelato:cone+scoop(tea,34,35)+scoop(pink,65,35)+scoop(cream,50,22),
 pudding:pudding(brown,dark)+place(swirl,48,30,.9),
 shake:drink('#ffe3ac',cream)+place(swirl,47,31,1.1)+oval(red,46,12,6),
 chip:cookie('#e7a357',dark),
 velvet:cake('#ba3747',cream,cream)+place(swirl,34,31)+place(berry,59,22,.78,19),
 slush:drink('#ffbf37','#fff193')+path(gold,'M10 12H48L32 40Z')+path(green,'M11 12Q20 3 47 10L48 15Z'),
 banana:box(gold,13,27,73,53,22)+oval('#ffdc76',40,54,28,27)+oval(cream,40,54,21)+oval('#f2bc43',40,54,11)+oval('#ffdf81',64,26,14,7),
 pie:tart+oval('#514079',50,49,32,13)+[28,42,56,70,35,49,63].map((x,i)=>oval('#6257a3',x,i<4?48:35,8)+oval('#b9a6da',x-3,i<4?45:32,2)).join(''),
 riceCake:cake('#f6dfb1',white,'#ffefd8')+oval('#b84e35',50,32,10,6),
 fudge:square('#85412a',11,46)+square('#a15233',53,49)+place(food.巧克力,25,0,1.14),
 tart:tart+oval(gold,50,48,17,8)+oval(cream,44,46,6,2)
}
export const pastry=art=>svg(plate+pastries[art])
export function chef(i){
 const color=['#f0a759','#f5c4c8','#d79b76','#dfb161'][i]
 const ears=i===1?oval(color,23,36,11,32)+oval(color,77,36,11,32):
  oval(color,20,42,15)+oval(color,80,42,15)
 return svg(ears+oval(color,50,60,40,34)+oval('#fff0cc',50,71,19,13)+
  oval(dark,34,56,4,5)+oval(dark,66,56,4,5)+oval(dark,50,66,6,4)+
  oval('#ec8885',24,68,6,4)+oval('#ec8885',76,68,6,4)+
  box(cream,27,19,46,22,4)+oval(white,30,22,13)+oval(white,70,22,13)+oval(white,50,17,17)+box('#fffded',29,32,42,6))
}
