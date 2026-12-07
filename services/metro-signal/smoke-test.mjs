// 先运行 npm run dev:signal；此测试使用真实本机 Worker HTTP / WebSocket。
import assert from 'node:assert/strict';
import WebSocket from 'ws';
const base = process.env.SIGNAL_TEST_URL || 'http://127.0.0.1:8787';
const origin = 'http://127.0.0.1:5174';
const sockets = [];
async function post(path, input = {}, expected = 200, from = origin) {
  const r = await fetch(`${base}${path}`, { method:'POST', headers:{Origin:from,'Content-Type':'application/json'}, body:JSON.stringify(input) });
  const data = await r.json(); assert.equal(r.status, expected, JSON.stringify(data));
  if(from===origin)assert.equal(r.headers.get('Access-Control-Allow-Origin'), origin);
  return data;
}
async function connect(identity) {
  const url = new URL(`${base}/rooms/${identity.code}/socket`);url.protocol=url.protocol==='https:'?'wss:':'ws:';url.search=new URLSearchParams({id:identity.id,token:identity.token});
  const ws=new WebSocket(url,{origin});sockets.push(ws);ws.messages=[];
  ws.on('message',raw=>ws.messages.push(JSON.parse(raw)));
  await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});return ws;
}
async function wait(ws, predicate) {
  const until=Date.now()+5000;
  while(Date.now()<until){const i=ws.messages.findIndex(predicate);if(i>=0)return ws.messages.splice(i,1)[0];await new Promise(r=>setTimeout(r,20));}
  throw new Error('未收到预期 WebSocket 消息');
}
const send=(ws,m)=>ws.send(JSON.stringify(m));
try {
  assert.equal((await (await fetch(`${base}/health`)).json()).ok,true);
  await post('/rooms',{name:'bad'},403,'https://untrusted.example');
  const h=await post('/rooms',{name:'测试房主'});assert.match(h.code,/^\d{6}$/);const host=await connect(h);
  const members=await Promise.all(Array.from({length:4},(_,i)=>post(`/rooms/${h.code}/join`,{name:`测试朋友${i+1}`})));
  const guests=[];for(const m of members)guests.push(await connect(m));
  await post(`/rooms/${h.code}/join`,{name:'第六人'},409);
  const roster=await wait(host,m=>m.type==='room'&&m.members.length===5&&m.members.every(p=>p.online));
  assert.equal(JSON.stringify(roster).includes('token'),false);
  send(host,{type:'signal',to:members[0].id,kind:'offer',nonce:'negotiation1',data:'offer-test',from:'spoof'});
  const offer=await wait(guests[0],m=>m.type==='signal');assert.equal(offer.from,h.id);assert.equal(offer.data,'offer-test');
  send(guests[0],{type:'signal',to:h.id,kind:'answer',nonce:'negotiation1',data:'answer-test'});
  assert.equal((await wait(host,m=>m.type==='signal')).data,'answer-test');
  // 猜中房间码也不能冒用已有座位；另一房间的身份不可打开此房间 socket。
  const badUrl=new URL(`${base}/rooms/${h.code}/socket`);badUrl.protocol=badUrl.protocol==='https:'?'wss:':'ws:';badUrl.search=new URLSearchParams({id:h.id,token:'wrong'});
  await new Promise((resolve,reject)=>{const bad=new WebSocket(badUrl,{origin});bad.on('unexpected-response',(_,r)=>{assert.equal(r.statusCode,403);r.resume();bad.terminate();resolve();});bad.on('error',()=>{});bad.on('open',()=>{bad.close();reject(new Error('非法身份通过'));});});
  const other=await post('/rooms',{name:'另一房间'});const outsider=await connect(other);
  send(host,{type:'signal',to:other.id,kind:'offer',nonce:'outside',data:'cross-room'});
  send(guests[0],{type:'signal',to:members[1].id,kind:'offer',nonce:'guest-to-guest',data:'forbidden'});
  send(guests[0],{type:'lock',requestId:'not-host'});
  send(host,{type:'sync'});await wait(host,m=>m.type==='room'&&!m.locked);
  send(host,{type:'lock',requestId:'start'});await wait(host,m=>m.type==='locked'&&m.requestId==='start');
  await post(`/rooms/${h.code}/join`,{name:'开局后加入'},409);
  // 已锁房仍允许原 token 恢复，原连接被替换，新连接保持原座位。
  const resumed=await post(`/rooms/${h.code}/join`,{id:members[0].id,token:members[0].token});assert.equal(resumed.id,members[0].id);
  const restored=await connect(resumed);await wait(restored,m=>m.type==='room'&&m.locked);
  send(host,{type:'state',hand:['must-not-relay']});send(host,{type:'ping'});await wait(host,m=>m.type==='pong');
  await new Promise(r=>setTimeout(r,100));
  assert.equal(outsider.messages.some(m=>m.type==='signal'),false);assert.equal(guests[1].messages.some(m=>m.type==='signal'),false);
  assert.equal(restored.messages.some(m=>m.type==='state'),false);
  send(host,{type:'close'});await wait(restored,m=>m.type==='closed');await post(`/rooms/${h.code}/join`,{},404);
  send(outsider,{type:'close'});
  console.log('PASS: 真实 Worker 建房、并发五人加入、人数限制、CORS、身份认证、信令转发与隔离、锁房、重连、关房。');
} finally { for(const ws of sockets)ws.terminate(); }
