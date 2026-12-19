export const board=`
 <div class="toolbar">
  <b id="round"></b>
  <button id="history">对局记录</button>
  <button id="new">新对局</button>
  <a id="friends" href="room_battle.html">朋友对战</a>
 </div>
 <div id="players" aria-label="玩家进度"></div>
 <div class="notice"><strong id="turn"></strong><span id="message" role="status"></span></div>
 <div id="curtain" hidden>
  <div id="portrait"></div><h2 id="next-chef"></h2>
  <p>手牌已隐藏，交给下一位玩家后再继续。</p>
  <button class="cta" id="ready">查看我的手牌</button>
 </div>
 <div id="table">
  <section>
   <h2>甜点橱窗 <small id="menu-info"></small></h2>
   <div id="menu"></div>
  </section>
  <section>
   <h2>原料区 <small id="draw-info"></small></h2>
   <button id="focus-recipe" hidden></button>
   <div id="market"></div>
  </section>
  <section class="pantry" aria-label="我的手牌">
   <h2>我的手牌 <small id="hand-info"></small><button id="expand-hand">展开</button></h2>
   <div id="hand"></div>
  </section>
 </div>
 <div id="result" hidden></div>
 <div id="rules-content">
  <p>第一位拿 4 张普通原料，第二位拿 5 张，第三位起各拿 4 张普通原料和 1 张万能牌。每回合二选一。</p>
  <ol>
   <li>摸两次原料。每次可选明牌或暗牌，明牌立即补足 5 张。明牌万能牌只能第一次拿，拿 1 张就用完本回合的两次摸牌机会。暗摸到万能牌只占一次。摸牌后本回合不能制作。</li>
   <li>制作一份甜点。点开配方，每张万能牌可替代一张任意原料。默认先用普通原料，有多余万能牌时可改选。确认后扣料，收下甜点，橱窗补至 6 张。</li>
  </ol>
  <p>有人做满 6 份，继续到本轮最后一位玩家结束。先自己加总每张甜点的分数，再点「查看最终结果」。总分高者获胜，同分时剩余原料牌更少者胜，仍相同则并列。</p>
  <p>8 种原料各 7 张，另有 4 张万能牌和 25 张甜点牌。暗牌耗尽时洗回已用原料。没有合法的第二摸时自动换人。无合法行动时自动跳过，全员无法行动则提前计分。</p>
  <small>红框标出缺少的原料，紫星旁的数字表示要用几张万能牌。橱窗里的每份配方单独计算，制作时才扣牌。点甜点后选「收集这份」，高亮可补缺的明牌。点玩家名字可以查看已完成的甜点。</small>
 </div>
`
