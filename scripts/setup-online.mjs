import { spawn } from 'node:child_process';
import { access, readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline/promises';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export function pageOrigin(value) {
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('请输入完整的 HTTPS 网页地址，例如 https://你的用户名.github.io/项目名/');
  return url.origin;
}
export function defaultPageURL(pkg, config) {
  const origin = String(config.vars?.ALLOWED_ORIGINS || '').split(',').find(x => x.trim().startsWith('https://'));
  if (origin) return origin.trim();
  const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
  const match = repo?.match(/github\.com[/:]([^/]+)\/([^/#]+?)(?:\.git)?$/);
  if (!match) return '';
  return `https://${match[1]}.github.io/${match[2].toLowerCase() === `${match[1]}.github.io`.toLowerCase() ? '' : `${match[2]}/`}`;
}
export function serviceHostname(value) {
  const name = value.trim().toLowerCase();
  if (name.length > 253 || !name.includes('.') || name.split('.').some(part => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)) || /^[\d.]+$/.test(name) || /(?:^|\.)(?:workers\.dev|github\.io)$/.test(name)) {
    throw new Error('服务域名请只填写自有域名的主机名，例如 metro.xiaochuanmath.world，不含协议、路径或端口。');
  }
  return name;
}
export function setupOptions(args) {
  const options = { checkOnly: false, serviceDomain: '', zoneName: '' };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--check') options.checkOnly = true;
    else if (args[i] === '--domain' && args[i + 1] && !options.serviceDomain) options.serviceDomain = serviceHostname(args[++i]);
    else if (args[i] === '--zone' && args[i + 1] && !options.zoneName) options.zoneName = serviceHostname(args[++i]);
    else throw new Error('可用命令：npm run setup:online [-- --domain metro.你的域名 --zone 你的主域名 --check]');
  }
  return options;
}
export function deployedURL(output, workerName, preferredDomain = '') {
  for (const line of output.trim().split('\n').reverse()) {
    let row; try { row = JSON.parse(line); } catch { continue; }
    if (row.type !== 'deploy' || row.worker_name !== workerName) continue;
    for (const target of row.targets || []) {
      if (typeof target !== 'string') continue;
      try {
        const endpoint = target.replace(/\s+\(custom domain(?: - zone (?:id|name): [a-zA-Z0-9.-]+)?\)$/, '');
        const url = new URL(endpoint.startsWith('https://') ? endpoint : `https://${endpoint}`);
        const expected = preferredDomain ? url.hostname === preferredDomain : url.hostname.startsWith(`${workerName}.`) && url.hostname.endsWith('.workers.dev');
        if (expected && url.protocol === 'https:' && !url.port && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) return url.origin;
      } catch { /* ignore non-URL targets such as cron triggers */ }
    }
  }
  throw new Error(`部署已返回，但未找到本服务${preferredDomain ? `的自定义域名 ${preferredDomain}` : '的 workers.dev 地址'}。网页原配置未改动；请检查 Wrangler 输出后重试。`);
}
function runProcess(command, args, { cwd, env, capture = false } = {}) {
  return new Promise((resolveResult, reject) => {
    const child = spawn(command, args, { cwd, env, shell: false, stdio: capture ? ['inherit','pipe','pipe'] : 'inherit' });
    let stdout = '', stderr = '';
    child.stdout?.on('data', data => { stdout += data; });
    child.stderr?.on('data', data => { stderr += data; });
    child.on('error', reject);
    child.on('close', code => resolveResult({ code, stdout, stderr }));
  });
}
export async function setupOnline({ root = projectRoot, ask, run = runProcess, log = console.log, env = process.env, fetchFn = fetch, checkOnly = false, serviceDomain = '', zoneName = '' } = {}) {
  const configPath = join(root, 'services/metro-signal/wrangler.jsonc');
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const suggested = defaultPageURL(pkg, config);
  const input = await ask(`你的 GitHub Pages / 自定义域名网页地址${suggested ? `（回车使用 ${suggested}）` : ''}：`);
  const origin = pageOrigin(input.trim() || suggested);
  const origins = [...new Set([...String(config.vars?.ALLOWED_ORIGINS || '').split(',').map(x=>x.trim()).filter(Boolean), origin])];
  const nextConfig = { ...config, workers_dev: true, vars: { ...config.vars, ALLOWED_ORIGINS: origins.join(',') } };
  const routes = config.routes || (config.route ? [config.route] : []);
  const domain = serviceDomain || routes.find(route => route.custom_domain === true)?.pattern || '';
  if (zoneName && !domain) throw new Error('指定 --zone 时请同时提供 --domain 服务域名，或先配置自定义域名路由。');
  if (domain) {
    const hostname = serviceHostname(domain);
    const pageHost = new URL(origin).hostname;
    if (hostname === pageHost) throw new Error('请使用独立的服务子域名，不能覆盖当前 GitHub Pages 网页域名。');
    const existing = routes.find(route => route.custom_domain === true && route.pattern === hostname);
    const route = { pattern: hostname, custom_domain: true };
    // 优先采用明确指定 / 已有的站点；只在网页域名是服务的父域名时建议沿用。
    // 不通过截取最后两段猜测，以免误判 example.com.cn 等域名。
    if (!zoneName && existing?.zone_id) route.zone_id = existing.zone_id;
    else {
      const zone = zoneName || existing?.zone_name || (hostname.endsWith(`.${pageHost}`) ? pageHost : '');
      if (zone) {
        route.zone_name = serviceHostname(zone);
        if (hostname !== route.zone_name && !hostname.endsWith(`.${route.zone_name}`)) throw new Error('服务域名不属于指定的 --zone 站点，请填写 Cloudflare 中的实际主域名。');
      }
    }
    // 将本次选择放在首位，后续无参数部署仍沿用它，同时保留其他已配置路由。
    nextConfig.routes = [route, ...routes.filter(route => (typeof route === 'string' ? route : route.pattern) !== hostname)];
    delete nextConfig.route;
    log(`连接服务将绑定 https://${hostname}；此域名须属于当前 Cloudflare 账号中已激活的站点。不要预先给该子域名添加 CNAME。`);
    if (route.zone_name || route.zone_id) log(`指定 Cloudflare 站点：${route.zone_name || route.zone_id}。脚本不会创建站点或修改注册商的 Nameserver。`);
  }
  log(`网页来源：${origin}\n将部署连接服务 ${config.name}，成功后自动填写网页中的服务地址。`);
  if (checkOnly) { log('检查完成：未登录、未部署、未改写配置。'); return { origin }; }

  const cli = join(root, 'node_modules/wrangler/bin/wrangler.js');
  try { await access(cli); } catch {
    log('首次运行，正在安装项目依赖…');
    const npmArgs = ['ci', '--cache', join(root, '.cache/npm')];
    const install = env.npm_execpath ? await run(process.execPath, [env.npm_execpath, ...npmArgs], { cwd:root, env }) : await run('npm', npmArgs, { cwd:root, env });
    if (install.code !== 0) throw new Error('依赖安装未完成，请检查网络后重新执行 npm run setup:online。');
  }
  // 文件在忽略目录内；只记录公开部署结果，不写入身份令牌。
  const workDir = join(root, 'services/metro-signal/.wrangler'); await mkdir(workDir, { recursive:true });
  const temp = await mkdtemp(join(workDir, 'setup-'));
  const runEnv = { ...env, WRANGLER_SEND_METRICS:'false', WRANGLER_LOG_PATH:join(temp, 'wrangler.log') };
  try {
    const who = await run(process.execPath, [cli, 'whoami', '--json'], { cwd:root, env:runEnv, capture:true });
    if (who.code !== 0) {
      log('请在即将打开的 Cloudflare 网页中完成登录授权，完成后会自动继续。');
      const login = await run(process.execPath, [cli, 'login'], { cwd:root, env:runEnv });
      if (login.code !== 0) throw new Error('Cloudflare 登录未完成；可稍后重新运行此命令。');
    }
    const stagedPath = join(temp, 'wrangler.json');
    await writeFile(stagedPath, JSON.stringify({ ...nextConfig, main:resolve(dirname(configPath), config.main) }, null, 2)+'\n');
    const outputPath = join(temp, 'deployment.jsonl');
    const result = await run(process.execPath, [cli, 'deploy', '--config', stagedPath], { cwd:root, env:{ ...runEnv, WRANGLER_OUTPUT_FILE_PATH:outputPath } });
    if (result.code !== 0) throw new Error(`部署未完全完成，本地网页配置未改动；Cloudflare 可能已更新代码或部分路由，成功的线上修改不会自动回滚。${domain ? '若提示 10082 / 无法确定 zone，请确认主域名在当前账号的站点列表中且为 Active；也可用 --zone 主域名显式指定。仅有 Worker 或 GitHub 自定义域名并不代表已接入 Cloudflare 站点。' : '请按上方提示处理后重试。'}`);
    const url = deployedURL(await readFile(outputPath, 'utf8'), config.name, domain ? serviceHostname(domain) : '');
    const secrets = await run(process.execPath, [cli, 'secret', 'list', '--format', 'json', '--config', stagedPath], { cwd:root, env:runEnv, capture:true });
    let names;
    try { names = JSON.parse(secrets.stdout); } catch { /* report below without logging secrets */ }
    if (secrets.code !== 0 || !Array.isArray(names)) throw new Error('服务已部署，但未能检查家庭口令。请重新运行 npm run setup:online；当前网页配置尚未更新。');
    if (!names.some(secret => secret.name === 'FAMILY_PASSCODE')) {
      log('首次启用家庭保护：请在下方输入 8–128 个字符的家庭口令（建议不易猜的字母和数字组合）。输入由 Wrangler 隐藏，保存在 Cloudflare Secret 中，不写入代码或邀请链接。');
      const secret = await run(process.execPath, [cli, 'secret', 'put', 'FAMILY_PASSCODE', '--config', stagedPath], { cwd:root, env:runEnv });
      if (secret.code !== 0) throw new Error('服务已部署，但家庭口令未设置完成，创建和加入房间将被拒绝。重新运行 npm run setup:online 即可继续。');
    } else log('已保留现有家庭口令，无需重新设置。');
    // 记录已经部署的域名，后续普通更新继续使用它；新域名验证通过前不切换网页。
    await writeFile(configPath, JSON.stringify(nextConfig, null, 2)+'\n');
    log(`\n配置已保存：${url}`);
    let health;
    try {
      const response = await fetchFn(`${url}/health`, { signal:AbortSignal.timeout(10000) });
      health = await response.json();
      if (!response.ok || health.ok !== true || health.protocol !== 2) throw new Error();
      const cors = await fetchFn(`${url}/rooms`, { method:'OPTIONS', headers:{ Origin:origin, 'Access-Control-Request-Method':'POST', 'Access-Control-Request-Headers':'Content-Type' }, signal:AbortSignal.timeout(10000) });
      if (!cors.ok || cors.headers.get('Access-Control-Allow-Origin') !== origin) throw new Error();
      log('服务访问与网页来源检查通过。');
    } catch {
      if (domain) throw new Error(`自定义域名已部署，但 ${url} 的健康检查或跨域检查尚未通过。网页服务地址未切换；请等待 DNS / 证书生效，确认当前网络可访问后重新运行 npm run setup:online。`);
      log('配置已保存，但本机暂未完成在线连通性检查。服务可能仍在生效，请稍后打开网页验证。');
    }
    if (health?.configured === false) throw new Error('服务已部署，但家庭口令必须为 8–128 个字符。运行 npm run setup:family 重新设置；口令有效前无法创建或加入房间。');
    await writeFile(join(root, 'metro_wander/room_config.mjs'), `// 由 npm run setup:online 自动填写；这是公开地址，不是密钥。\nexport const SIGNAL_URL = ${JSON.stringify(url)};\n`);
    log('配置完成。最后一步：像平时一样把项目提交到 GitHub Pages，等待网页发布。无需手动复制服务地址。');
    return { origin, url };
  } finally { await rm(temp, { recursive:true, force:true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let rl;
  try {
    const options = setupOptions(process.argv.slice(2));
    await setupOnline({ ...options, ask:async prompt => { rl = createInterface({ input:process.stdin, output:process.stdout }); try { return await rl.question(prompt); } finally { rl.close(); } } });
  } catch (error) { console.error(`\n${error.message}`); process.exitCode = 1; }
  finally { rl?.close(); }
}
