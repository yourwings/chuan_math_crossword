// Small, local illustrations for the game tiles.
const blue='#498fe6',red='#ff765d',yellow='#ffbf40',green='#22b59c',purple='#8c78e6',ink='#294557'
const rect=(x,y,w,h,c,r=8)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`
const dot=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`
const txt=(x,y,t,size=24,c='white')=>`<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="900" fill="${c}">${t}</text>`
const line=(d,c,w=5)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
const rot=(angle,x,y,art)=>`<g transform="rotate(${angle} ${x} ${y})">${art}</g>`
const tiles=(letters,colors)=>[...letters].map((c,i)=>{
 const x=87+i%3*36,y=14+Math.floor(i/3)*36
 return rect(x,y,34,34,colors[i%colors.length],6)+txt(x+17,y+25,c,21,colors.length===1?ink:'white')
}).join('')
const cards=(a,b,c,d)=>rot(-13,110,70,rect(77,27,68,84,c)+txt(111,84,a,40))+
 rot(11,168,67,rect(137,21,68,84,d)+txt(171,79,b,36))
const board=rect(84,12,112,112,'#f7be69')+Array.from({length:5},(_,i)=>line('M96 '+(24+22*i)+'h88M'+(96+22*i)+' 24v88','#ab753f',1.6)).join('')
const train=rect(88,16,104,97,blue,22)+rect(96,33,88,45,ink)+rect(136,32,7,47,blue)+rect(124,21,32,7,'white')+dot(107,93,8,'white')+dot(173,93,8,'white')+line('M110 113l-9 10m69-10 9 10M120 96h40',ink,7)
const match=(x,y,a)=>rot(a,x,y,rect(x-6,y-47,12,94,'#ebac56',4)+rect(x-4,y-44,4,84,'#ffdc86',2)+rect(x-9,y-51,18,26,'#ef5e4f',9))
const art={
 dessert_master:['#ffe2d5',rect(65,105,150,11,'white',6)+rect(84,56,112,53,'#e5995c',14)+rect(84,76,112,11,'#fff3cc',3)+rect(82,48,116,22,'#f78da1',10)+dot(94,66,12,'#f78da1')+dot(123,65,14,'#f78da1')+dot(157,66,13,'#f78da1')+dot(185,65,12,'#f78da1')+dot(111,44,15,'white')+dot(168,44,15,'white')+dot(140,33,21,red)+line('M140 21l-10-8m10 8 11-9',green,7)+dot(132,32,3,'#fff7c3')+dot(147,37,3,'#fff7c3')],
 count_shapes:['#ceefff',rect(69,48,69,66,blue,12)+dot(171,83,35,yellow)+'<path d="M135 14L84 94H186Z" stroke="#fff" stroke-width="4" fill="#ff785d" stroke-linejoin="round"/>'+txt(135,82,'?',39)],
 tangram:['#ffedbd',rot(8,140,67,['90,17 190,17 140,67','90,17 140,67 90,117','90,117 115,92 165,92 140,117','140,117 190,67 190,117','115,92 140,67 165,92','140,67 165,42 190,67 165,92','165,42 190,17 190,67'].map((p,i)=>`<polygon points="${p}" stroke="white" stroke-width="2" fill="${[red,blue,purple,green,yellow,'#ff91b8','#76c846'][i]}"/>`).join(''))],
 match_math:['#ffdfcf',match(90,66,15)+match(139,66,90)+match(139,66,0)+match(195,66,15)],
 go_one_stroke:['#e4ddff',board+line('M96 112V46L140 24L184 46V112L96 46H184L96 112H184',ink,5)+[[96,112],[96,46],[140,24],[184,46],[184,112]].map(([x,y],i)=>dot(x,y,11,i===0?red:ink)).join('')],
 arithmetic_grid:['#cdf2e8',tiles('2+3+ +3+2',[green,blue,green,blue,'transparent',blue,green,blue,yellow])+dot(140,67,17,red)+txt(140,75,'5')],
 metro_wander:['#d2ebff',train],
 number_guess:['#fff0c6',rot(-12,130,60,rect(118,90,25,41,ink)+dot(130,57,46,blue)+dot(130,57,36,'white')+txt(130,75,'?',52,ink))+txt(191,55,'7',33,red)],
 sudoku:['#feddde',rect(82,9,116,116,purple)+tiles('8 4 531 9',['white'])],
 sliding_puzzle:['#dfedff',tiles('12345678 ',[blue,blue,blue,blue,yellow,blue,blue,blue,'#abcff4'])],
 guess_number:['#f8def5',cards('5','?',purple,red)],
 mental_arithmetic:['#ffebce',cards('−','+',red,green)],
 find_numbers:['#d5f6eb',tiles('368921574',[green,green,yellow,green,blue,green,blue,green,blue])],
 game_24points:['#ffe0ce',cards('2','4',red,yellow)],
 dice_adventure:['#dcdfff',rot(14,140,65,rect(93,17,94,94,'white',18)+dot(140,64,10,red)+[110,170].map(x=>dot(x,35,8,blue)+dot(x,93,8,blue)).join(''))],
 chuan_grocery_store:['#d8f3fc',dot(115,53,27,red)+dot(164,53,26,green)+rect(79,57,122,54,yellow)+line('M106 59l22-37m46 37-22-37',ink,8)+line('M112 72v23m28-23v23m28-23v23','white',8)],
 treasure_hunt:['#ffeab1',rect(79,26,122,86,'#af663a',16)+rect(79,26,122,48,yellow,14)+rect(79,66,122,10,ink)+rect(125,55,30,36,'#ffda69')+dot(140,70,6,ink)],
 go_game:['#fce8ce',board+dot(118,46,17,ink)+dot(162,90,17,ink)+dot(162,46,17,'white')+dot(118,90,17,'white')],
 guess_1a2b:['#dcdfff',cards('1A','2B',blue,purple)],
 chengyu_chain:['#ffdfd9',cards('接','龙',red,yellow)],
 pinyin_game:['#d4f0e8',cards('ā','b',green,blue)]
}
export function picture(id){
 const [bg,shape]=art[id]
 return `<svg aria-hidden="true" viewBox="0 0 280 138"><rect width="280" height="138" fill="${bg}"/>
 <path d="M0 117Q70 88 148 113T280 88V138H0" fill="white" opacity=".25"/>
 ${dot(47,95,5,'#ffffffaa')+dot(213,34,4,'white')+line('M59 48v14m-7-7h14M228 86v11m-5-5h10','white',4)}
 <g style="filter:drop-shadow(0 4px 0 #263d492b)">${shape}</g></svg>`
}
