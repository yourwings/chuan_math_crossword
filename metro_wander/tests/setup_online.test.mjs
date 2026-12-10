import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pageOrigin, defaultPageURL, deployedURL, setupOnline, serviceHostname, setupOptions } from '../../scripts/setup-online.mjs';

test('完整 Pages 链接自动提取 Origin，默认地址支持仓库页及个人主页',()=>{
  assert.equal(pageOrigin('https://yourwings.github.io/project/metro_wander/room_battle.html#room=123456'),'https://yourwings.github.io');
  assert.equal(defaultPageURL({repository:{url:'git+https://github.com/yourwings/chuan_math_crossword.git'}},{}),'https://yourwings.github.io/chuan_math_crossword/');
  assert.equal(defaultPageURL({repository:'git@github.com:yourwings/yourwings.github.io.git'},{}),'https://yourwings.github.io/');
  assert.equal(defaultPageURL({}, {vars:{ALLOWED_ORIGINS:'http://localhost:5174,https://play.example.com'}}),'https://play.example.com');
  for(const value of ['http://example.com','https://user:password@example.com','not a URL'])assert.throws(()=>pageOrigin(value));
});
test('只从当前 Worker 的结构化成功结果读取地址，不误用文档链接或其他 Worker',()=>{
  const records=[{type:'deploy',worker_name:'other',targets:['https://other.team.workers.dev']},{type:'deploy',worker_name:'chuan-metro-signal',targets:['https://docs.example.com/','chuan-metro-signal.team.workers.dev']}].map(JSON.stringify).join('\n');
  assert.equal(deployedURL(records,'chuan-metro-signal'),'https://chuan-metro-signal.team.workers.dev');
  assert.throws(()=>deployedURL(JSON.stringify({type:'deploy',worker_name:'chuan-metro-signal',targets:['https://chuan-metro-signal.fake.workers.dev.evil.com']}),'chuan-metro-signal'));
});
async function fixture(t) {
  const root=await mkdtemp(join(tmpdir(),'metro-setup-test-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const configPath=join(root,'services/metro-signal/wrangler.jsonc');
  await mkdir(join(root,'services/metro-signal'),{recursive:true});await mkdir(join(root,'metro_wander'),{recursive:true});
  await mkdir(join(root,'node_modules/wrangler/bin'),{recursive:true});await writeFile(join(root,'node_modules/wrangler/bin/wrangler.js'),'');
  const config={name:'chuan-metro-signal',main:'worker.mjs',vars:{ALLOWED_ORIGINS:'http://localhost:5174,https://old.example.com'}};
  await writeFile(configPath,JSON.stringify(config));await writeFile(join(root,'package.json'),'{}');
  const front=join(root,'metro_wander/room_config.mjs');await writeFile(front,'old configuration');
  const calls=[],logs=[];
  const run=async(command,args,opts)=>{
    calls.push(args);
    if(args.includes('deploy')){
      const staged=JSON.parse(await readFile(args[args.indexOf('--config')+1],'utf8'));
      assert.equal(staged.main,join(root,'services/metro-signal/worker.mjs'));
      assert.match(staged.vars.ALLOWED_ORIGINS,/https:\/\/play.example.com/);
      await writeFile(opts.env.WRANGLER_OUTPUT_FILE_PATH,JSON.stringify({type:'deploy',worker_name:'chuan-metro-signal',targets:['https://chuan-metro-signal.team.workers.dev',...(staged.routes||[]).filter(r=>r.custom_domain).map(r=>`${r.pattern} (custom domain${r.zone_name ? ` - zone name: ${r.zone_name}` : r.zone_id ? ` - zone id: ${r.zone_id}` : ''})`)]})+'\n');
    }
    return {code:0,stdout:JSON.stringify([{name:'FAMILY_PASSCODE'}])};
  };
  const opts={root,ask:async()=> 'https://play.example.com/project/',run,log:m=>logs.push(m),env:{},fetchFn:async(url,init)=>({ok:true,json:async()=>({ok:true,protocol:2,configured:true}),headers:new Headers({'Access-Control-Allow-Origin':init.headers?.Origin||''})})};
  return{root,configPath,config,front,calls,logs,run,opts};
}
test('已登录时一次部署并回写两个配置，保留原有允许来源',async t=>{
  const f=await fixture(t);await setupOnline(f.opts);
  assert.equal(f.calls.length,3);assert.ok(f.calls[0].includes('whoami'));assert.ok(f.calls[1].includes('deploy'));
  const config=JSON.parse(await readFile(f.configPath));assert.equal(config.main,'worker.mjs');assert.equal(config.vars.ALLOWED_ORIGINS,'http://localhost:5174,https://old.example.com,https://play.example.com');
  assert.match(await readFile(f.front,'utf8'),/https:\/\/chuan-metro-signal.team.workers.dev/);
  assert.ok(f.logs.some(x=>x.includes('检查通过')));
});
test('未登录时先完成登录再部署，依赖缺失时自动安装',async t=>{
  const f=await fixture(t);await rm(join(f.root,'node_modules'),{recursive:true});
  const steps=[];
  await setupOnline({...f.opts,run:async(command,args,opts)=>{steps.push(args.includes('ci')?'install':args[1]);if(args.includes('whoami'))return{code:1};return f.run(command,args,opts);}});
  assert.deepEqual(steps,['install','whoami','login','deploy','secret']);
});
test('登录或部署失败不覆盖项目配置',async t=>{
  for(const failAt of ['login','deploy']){
    const f=await fixture(t);
    await assert.rejects(setupOnline({...f.opts,run:async(command,args)=>({code:args.includes(failAt)||failAt==='login'&&args.includes('whoami')?1:0})}));
    assert.equal(await readFile(f.configPath,'utf8'),JSON.stringify(f.config));assert.equal(await readFile(f.front,'utf8'),'old configuration');
  }
});
test('部署返回缺少地址时不把无效配置写进网页',async t=>{
  const f=await fixture(t);
  await assert.rejects(setupOnline({...f.opts,run:async(command,args,opts)=>{const result=await f.run(command,args,opts);if(args.includes('deploy'))await writeFile(opts.env.WRANGLER_OUTPUT_FILE_PATH,'{}');return result;}}),/未找到/);
  assert.equal(await readFile(f.front,'utf8'),'old configuration');assert.equal(await readFile(f.configPath,'utf8'),JSON.stringify(f.config));
});
test('检查模式不登录不部署不写配置，连通性失败保留已部署的正确地址',async t=>{
  const f=await fixture(t);await setupOnline({...f.opts,checkOnly:true});assert.equal(f.calls.length,0);assert.equal(await readFile(f.front,'utf8'),'old configuration');
  await setupOnline({...f.opts,fetchFn:async()=>{throw new Error('offline');}});assert.match(await readFile(f.front,'utf8'),/workers.dev/);assert.ok(f.logs.some(x=>x.includes('暂未完成')));
});

test('首次部署提示通过 Secret 设置口令，后续部署不覆盖；设置失败不放行',async t=>{
  const f=await fixture(t);
  await setupOnline({...f.opts,run:async(command,args,opts)=>{
    if(args.includes('list')){f.calls.push(args);return{code:0,stdout:'[]'};}
    return f.run(command,args,opts);
  }});
  assert.ok(f.calls.some(a=>a.includes('put')&&a.includes('FAMILY_PASSCODE')));
  assert.equal((await readFile(f.configPath,'utf8')).includes('FAMILY_PASSCODE'),false);
  const failed=await fixture(t);
  await assert.rejects(setupOnline({...failed.opts,run:async(command,args,opts)=>{
    if(args.includes('list'))return{code:0,stdout:'[]'};
    if(args.includes('put'))return{code:1};
    return failed.run(command,args,opts);
  }}),/口令未设置完成/);
  assert.equal(await readFile(failed.front,'utf8'),'old configuration');
});
test('在线检查发现口令长度无效时明确要求重设，不报配置完成',async t=>{
  const f=await fixture(t);
  await assert.rejects(setupOnline({...f.opts,fetchFn:async()=>({ok:true,json:async()=>({ok:true,protocol:2,configured:false}),headers:new Headers({'Access-Control-Allow-Origin':'https://play.example.com'})})}),/setup:family/);
  assert.equal(f.logs.some(s=>s.startsWith('配置完成')),false);
});

test('服务域名参数严格验证，不能误把网页主域名覆盖成 Worker',async t=>{
  assert.equal(serviceHostname(' Metro.Example.com '),'metro.example.com');
  assert.deepEqual(setupOptions(['--domain','metro.example.com','--check']),{checkOnly:true,serviceDomain:'metro.example.com',zoneName:''});
  for(const name of ['https://metro.example.com','example.com/path','example.com:443','user@example.com','localhost','127.0.0.1','other.workers.dev','name.github.io','bad..example.com','-bad.example.com'])assert.throws(()=>serviceHostname(name));
  for(const args of [['--domain'],['--unknown'],['--domain','a.example.com','--domain','b.example.com']])assert.throws(()=>setupOptions(args));
  const f=await fixture(t);
  await assert.rejects(setupOnline({...f.opts,serviceDomain:'play.example.com'}),/不能覆盖/);
  assert.equal(f.calls.length,0);
});
test('部署返回地址优先匹配自定义域名，不匹配时不能悄悄回退 workers.dev',()=>{
  const output=JSON.stringify({type:'deploy',worker_name:'chuan-metro-signal',targets:['https://chuan-metro-signal.team.workers.dev','metro.example.com (custom domain)']});
  assert.equal(deployedURL(output,'chuan-metro-signal','metro.example.com'),'https://metro.example.com');
  assert.throws(()=>deployedURL(output,'chuan-metro-signal','other.example.com'),/未找到/);
  assert.throws(()=>deployedURL(JSON.stringify({type:'deploy',worker_name:'other',targets:['metro.example.com (custom domain)']}),'chuan-metro-signal','metro.example.com'));
});
test('一条命令绑定子域名，保留已有路由和口令，后续普通部署仍使用子域名',async t=>{
  const f=await fixture(t);
  const previous={pattern:'other.example.com',custom_domain:true};
  await writeFile(f.configPath,JSON.stringify({...f.config,routes:[previous]}));
  await setupOnline({...f.opts,serviceDomain:'metro.example.com'});
  const config=JSON.parse(await readFile(f.configPath,'utf8'));
  assert.deepEqual(config.routes,[{pattern:'metro.example.com',custom_domain:true},previous]);
  assert.match(await readFile(f.front,'utf8'),/https:\/\/metro.example.com/);
  assert.equal(f.calls.some(a=>a.includes('put')),false);
  await setupOnline(f.opts);
  assert.match(await readFile(f.front,'utf8'),/https:\/\/metro.example.com/);
});
test('已有自定义域名后重复部署不会覆盖回默认地址',async t=>{
  const f=await fixture(t);
  await setupOnline({...f.opts,serviceDomain:'metro.example.com'});
  await setupOnline(f.opts);
  assert.match(await readFile(f.front,'utf8'),/https:\/\/metro.example.com/);
  assert.equal(JSON.parse(await readFile(f.configPath,'utf8')).routes.length,1);
});
test('新域名健康检查、协议或跨域检查失败时保留旧网页地址，保存已部署路由供重试',async t=>{
  for(const failure of ['network','protocol','cors']){
    const f=await fixture(t);
    const fetchFn=async(url,init)=>{
      if(failure==='network')throw new Error('DNS pending');
      return{ok:true,json:async()=>({ok:true,protocol:failure==='protocol'?1:2,configured:true}),headers:new Headers({'Access-Control-Allow-Origin':failure==='cors'?'https://wrong.example.com':init.headers?.Origin||''})};
    };
    await assert.rejects(setupOnline({...f.opts,serviceDomain:'metro.example.com',fetchFn}),/网页服务地址未切换/);
    assert.equal(await readFile(f.front,'utf8'),'old configuration');
    assert.equal(JSON.parse(await readFile(f.configPath,'utf8')).routes[0].pattern,'metro.example.com');
    await setupOnline(f.opts);
    assert.match(await readFile(f.front,'utf8'),/https:\/\/metro.example.com/);
  }
});
test('自定义域名检查模式不部署、不修改配置',async t=>{
  const f=await fixture(t);
  await setupOnline({...f.opts,serviceDomain:'metro.example.com',checkOnly:true});
  assert.equal(f.calls.length,0);
  assert.equal(await readFile(f.front,'utf8'),'old configuration');
  assert.equal(await readFile(f.configPath,'utf8'),JSON.stringify(f.config));
});

test('显式站点名写入自定义域名路由，支持 Wrangler 带站点说明的成功输出',async t=>{
  const f=await fixture(t);
  await setupOnline({...f.opts,serviceDomain:'metro.example.com',zoneName:'example.com'});
  const config=JSON.parse(await readFile(f.configPath,'utf8'));
  assert.deepEqual(config.routes[0],{pattern:'metro.example.com',custom_domain:true,zone_name:'example.com'});
  assert.match(await readFile(f.front,'utf8'),/https:\/\/metro.example.com/);
  await setupOnline(f.opts);
  assert.equal(JSON.parse(await readFile(f.configPath,'utf8')).routes[0].zone_name,'example.com');
});
test('网页父域名可作为明确站点建议，已有 zone_id 保留且能解析部署结果',async t=>{
  const f=await fixture(t);
  await setupOnline({...f.opts,serviceDomain:'metro.play.example.com'});
  assert.equal(JSON.parse(await readFile(f.configPath,'utf8')).routes[0].zone_name,'play.example.com');
  await writeFile(f.configPath,JSON.stringify({...f.config,routes:[{pattern:'metro.example.com',custom_domain:true,zone_id:'0123456789abcdef0123456789abcdef'}]}));
  await setupOnline(f.opts);
  const route=JSON.parse(await readFile(f.configPath,'utf8')).routes[0];
  assert.equal(route.zone_id,'0123456789abcdef0123456789abcdef');
  assert.equal(route.zone_name,undefined);
  assert.match(await readFile(f.front,'utf8'),/https:\/\/metro.example.com/);
});
test('站点参数边界检查，错误站点不发起部署；部分失败提示不声称线上回滚',async t=>{
  assert.deepEqual(setupOptions(['--domain','metro.example.com','--zone','example.com','--check']),{checkOnly:true,serviceDomain:'metro.example.com',zoneName:'example.com'});
  assert.throws(()=>setupOptions(['--zone']));
  const f=await fixture(t);
  await assert.rejects(setupOnline({...f.opts,serviceDomain:'metro.example.com',zoneName:'other.com'}),/不属于/);
  await assert.rejects(setupOnline({...f.opts,zoneName:'example.com'}),/同时提供/);
  assert.equal(f.calls.length,0);
  await assert.rejects(setupOnline({...f.opts,serviceDomain:'metro.example.com',zoneName:'example.com',run:async(command,args,opts)=>args.includes('deploy')?{code:1}:f.run(command,args,opts)}),e=>/10082/.test(e.message)&&/不会自动回滚/.test(e.message));
  assert.equal(await readFile(f.front,'utf8'),'old configuration');
  assert.equal(await readFile(f.configPath,'utf8'),JSON.stringify(f.config));
});
