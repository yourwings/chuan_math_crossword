// 入口、分类和简明玩法在大厅与游戏内共用。
export const categories = ['全部游戏','数学计算','逻辑推理','观察记忆','策略桌游','语文练习']
export const games = [
 ['dessert_master','甜点大师',4,'收集原料，抢做甜点','每回合摸两次原料或制作一份甜点。明牌万能牌算两次。有人做满六份，本轮结束后算总分，同分时手牌少者胜。'],
 ['count_shapes','数图形',3,'找出藏起来的图形','数一数题目指定的图形，大的和小的都要算。挑战关需要自己输入个数。答对后，可以按大小查看每一个图形。'],
 ['tangram','七巧板',2,'拼出完整的轮廓','进阶关只标出两块大三角，挑战关只显示外轮廓。可以随时显示分块。把七块拼板拖到轮廓里，或先点拼板、再点目标。选中后可以旋转，平行四边形还可以翻面。形状和方向都对就会吸附。'],
 ['match_math','火柴棒数学',1,'移动火柴，让等式成立','先点一根火柴，再点一个虚线空位。数字和加减号都能改，等号固定不动。挑战关要移动两根不同的火柴，第一步可以暂时拼不成数字。'],
 ['go_one_stroke','围棋一笔画',2,'一笔连完所有线','从亮圈棋子出发，每条粗线只能走一次。可以反复经过棋子，交叉处没有棋子就不能转弯。可以拖动或逐个点，松手后接着走。'],
 ['arithmetic_grid','小川算术格',1,'填好横竖算式','从只有一个空格的算式入手。横向从左到右，纵向从上到下，交叉处共用一个数。数字输好后点确认，运算符直接点选。只用非负整数，除法要整除。第一次提示给思路，再点一次看答案。'],
 ['metro_wander','地铁漫游',4,'北京、成都 · 单人或联机','先选城市，再选模式。单人用车站牌连接起点和终点，对战时按线路接牌，先出完手牌就赢。'],
 ['number_guess','数字侦探',2,'根据大小猜数字','输入范围内的整数。猜大了就往小找，猜小了就往大找。每次试试范围中间的数字！'],
 ['sudoku','小川数独',2,'让数字各就各位','按棋盘大小填入 1 到 4、6 或 9。每行、每列和每宫不能重复。'],
 ['sliding_puzzle','数字华容道',2,'滑动方块排顺序','点空位旁边的方块，把它移到空位。按从小到大的顺序排列，右下角留空。'],
 ['guess_number','小川猜数字',3,'单人或双人记忆翻牌','从 1 开始，依次翻出藏起来的数字。翻错时记住它的位置。双人模式轮流翻牌，比比谁找到的多。'],
 ['mental_arithmetic','口算练习',1,'练一练心算速度','选择题型、题量和时限。先算括号，再算乘除，最后算加减。填空题求方框里的数。答对得 10 分，限时完成有剩余时间奖励。'],
 ['find_numbers','小川找数字',3,'按顺序找出数字','从 1 找到 99。个位数点一格，两位数先点十位，再点上下左右相邻的个位。用过的格子可以再选。'],
 ['game_24points','小川24点',1,'用四个数凑出 24','用加减乘除把四个数算成 24，每个数用一次。试试先凑出 3 和 8，或者 4 和 6。'],
 ['dice_adventure','骰子冒险',4,'1～4 人掷骰子闯关','轮到你时掷骰子，按点数前进。遇到特殊格子时按提示完成挑战，先到终点就赢。'],
 ['chuan_grocery_store','小川杂货店',1,'挑选商品，计算总价','点商品加一件，用加减按钮调整数量。每样都能买多件，总价不能超过钱包里的钱。结算前可以核对小票。'],
 ['treasure_hunt','数字宝藏',4,'用工具挖出宝藏','选铲子、钻头或炸弹，再点要挖的格子。工具数量有限，尽量多找宝藏。'],
 ['go_game','围棋',4,'执黑棋，挑战电脑','黑棋先行，在棋盘交叉点落子。围住对方的棋子就能提子，双方连续停一手后结算。'],
 ['guess_1a2b','1A2B 猜数字',2,'推理数字和位置','猜一串互不重复的数字。A 表示数字和位置都对，B 表示数字对了但位置不对。'],
 ['chengyu_chain','成语接龙',5,'首尾相接的成语','选一个首字与上个成语末字相同的成语。每题有两次机会，两次都选错就结束本轮。'],
 ['pinyin_game','拼音小练兵',5,'读拼音，认词语','看汉字写拼音，或读拼音选词。拼音可以不加空格和声调，ü 也可以输入 v。每题只能提交一次。']
].map(([id,title,category,subtitle,rule],i)=>({id,title,category,subtitle,rule,fresh:i<4,
 href:id+'/'+(id==='metro_wander'?'main':'index')+'.html'}))

export function read(key, fallback) {
 try {
  const value=JSON.parse(localStorage.getItem('xc:'+key)) ?? fallback
  if(Array.isArray(fallback)&&!Array.isArray(value))return fallback
  if(key==='recent'||key==='favorites')return [...new Set(value)].filter(id=>games.some(g=>g.id===id))
  if(typeof fallback==='boolean'&&typeof value!=='boolean')return fallback
  return value
 } catch { return fallback }
}
export function save(key, value) {
 try { localStorage.setItem('xc:'+key,JSON.stringify(value)) } catch { /* 隐私模式下仍可玩 */ }
}
const paths={
 star:'M12 2l3 6.4 7 1-5 4.9 1.2 7L12 18l-6.2 3.3 1.2-7-5-4.9 7-1Z',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
 sound:'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
 mute:'M3 9h4l5-4v14l-5-4H3z M16 9l6 6m0-6-6 6',
 back:'M10 5l-7 7 7 7M3 12h18',right:'M9 6l6 6-6 6',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.2',
 all:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 math:'M3 6h7M6.5 2.5v7M14 6h7M4 14l5 6m0-6-5 6m10-5h7m-7 4h7',
 logic:'M9 18h6m-5 3h4M9 15c0-3-4-3-4-7a7 6 0 0 1 14 0c0 4-4 4-4 7z',
 eye:'M2 12Q12-3 22 12Q12 27 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 dice:'M6 3h12q3 0 3 3v12q0 3-3 3H6q-3 0-3-3V6q0-3 3-3zM8 8v.5m4 3.5v.5m4 3.5v.5',
 book:'M12 6Q8 3 2 5v14q5-2 10 1 5-3 10-1V5q-6-2-10 1v14'
}
export const icon=name=>`<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`
let audio
export function tone(win=false){
 if(!read('sound',true) || !window.AudioContext)return
 try{
  audio??=new AudioContext()
  if(audio.state==='suspended')audio.resume()
  ;(win?[523,659,784]:[540]).forEach((hz,i)=>{
   const t=audio.currentTime+i*.1,o=audio.createOscillator(),g=audio.createGain()
   o.frequency.value=hz;g.gain.setValueAtTime(.045,t);g.gain.exponentialRampToValueAtTime(.0001,t+.15)
   o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.16)
  })
 } catch {}
}
export function soundButton(button){
 function refresh(){
  const on=read('sound',true)
  button.innerHTML=icon(on?'sound':'mute')
  button.title=on?'关闭音效':'打开音效'
  button.setAttribute('aria-label',button.title)
 }
 refresh()
 button.onclick=()=>{save('sound',!read('sound',true));refresh()}
 window.addEventListener('pageshow',refresh)
 document.addEventListener('click',e=>{if(e.target.closest('button,a'))tone()})
}
