# 朋友对战：一次部署，房间码 / 扫码加入

网页继续使用 GitHub Pages；GitHub Pages 不运行 WebSocket 后端。此目录的 Cloudflare Worker + SQLite Durable Object 只管理房间和交换 WebRTC 连接信息。游戏裁判运行在房主浏览器，手牌和行动通过同一 Wi-Fi 的 WebRTC 数据通道传输。

## 给玩家的流程

1. 打开“小川地铁漫游 → 朋友对战（2–5 人）”。
2. 房主填写昵称，创建房间，显示 6 位房间码和邀请二维码。
3. 朋友在自己的设备输入房间码，或者用系统相机扫描二维码打开网页，再填写昵称并加入。
4. 所有人点击准备，房主点击开始。支持 2、3、4、5 人，每人 8 张。
5. 三人及以上先出完者进入观战，其余玩家继续，最后一位自动取得末名。全员准备后房主可以再开一局。

## 一次性部署：只运行一条命令

在项目根目录执行（需要 Node.js 和 Cloudflare 账号）：

```sh
npm run setup:online
```

1. 确认网页地址：脚本根据当前配置 / GitHub 仓库建议默认地址，正确就直接回车；使用自定义域名则粘贴实际网页地址。
2. 若尚未登录 Cloudflare，在自动打开的浏览器页面完成登录授权。首次使用 Workers 时，Cloudflare 可能还会提示设置子域名；多个账号时按提示选择目标账号。
3. 等脚本提示“配置完成”，像平时一样提交到 GitHub Pages。

脚本会自动安装缺少的依赖、配置网页允许来源、部署 Worker、读取生成的服务地址、写回 `room_config.mjs`，并检查服务连通性。不需要编辑两个配置文件或手动复制服务地址，也不会替你提交 Git 或发布 GitHub Pages。部署失败时不会覆盖原来的项目配置；修复提示的问题后重新运行同一条命令即可。

只想核对网页地址、不部署，可以运行 `npm run setup:online -- --check`。

普通玩家只需建房、输入六位码或扫码加入，无需运行以上命令。Cloudflare 套餐和免费额度以账号控制台为准。

<details>
<summary>手动部署（排错时使用）</summary>

`npm ci` → `npx wrangler login` → 在 `wrangler.jsonc` 的 `vars.ALLOWED_ORIGINS` 中添加网页 Origin → `npm run deploy:signal` → 把生成的 HTTPS 服务地址写入 `metro_wander/room_config.mjs` 的 `SIGNAL_URL`。

Origin 只包含协议和域名，例如 `https://yourwings.github.io`，不包含项目路径或末尾斜线；多个来源用逗号分隔。网页仍由 GitHub Pages 发布，连接服务由 Cloudflare 运行。

</details>

## 本机验证

两个终端分别执行：

```sh
npm run dev:signal
```

```sh
npm run dev:room
```

打开 `http://127.0.0.1:5174/metro_wander/room_battle.html`。开发页默认连接 `http://127.0.0.1:8787`。使用 2–5 个独立标签页，房主创建后其余输入房间码加入即可。同机多标签页验证的是流程与浏览器直连，不代表不同设备 Wi-Fi 一定可互通。如果浏览器没有提供 WebRTC，页面会在进入房间前提示；请换用支持此功能的浏览器。

```sh
npm run test:metro
npm run test:signal
```

`test:metro` 包含真实控制器（模拟 DOM / 连接）、规则、排名、快照隐私和断线恢复测试。`test:signal` 要求本机连接服务已启动，验证真实 HTTP / WebSocket 的建房、并发加入、五人上限、Origin、身份令牌、转发隔离、锁房、恢复身份和关房。

不要直接让手机打开电脑的 `127.0.0.1` 链接：它指向手机自身。**多设备推荐测试已部署的 GitHub Pages HTTPS 网页与 Worker**，再让设备连接同一 Wi-Fi。局域网 HTTP 页面可能受浏览器安全上下文限制，HTTPS 能避免这一差异。

开发者更新二维码依赖后执行 `npm run build:room-vendor`，提交生成的库与许可证。普通 Pages 发布不需要执行该命令。

## 行为与边界

- 需要联网访问网页和房间服务；只支持设备可互访的同一 Wi-Fi / 局域网。没有 TURN 中转，不保证跨网络直连，也无法绕过访客网络隔离、VPN 或路由器限制。
- 房间最多 5 个座位，开局前房主可移除空占座位。点击开始后服务锁房，不允许新玩家插队；已有身份可以重连。
- 房主不要刷新或关闭页面：游戏状态仅在房主内存中，没有房主迁移或云端存档。刷新后需另建房间。
- 加入者身份保存在该标签页的 `sessionStorage` 中。短暂掉线自动重连；原标签页刷新后，输入原房间码加入可恢复原手牌。换设备、隐私会话、清除数据或新开标签页不保证恢复身份。
- 未完成排名的玩家断线时暂停所有行动；已完成排名者断线不阻止其余玩家完成排名。所有人在线并准备后才能再开一局。
- 房间自创建起 12 小时后到期；只保存成员昵称、身份令牌和锁房状态，不保存游戏手牌。服务转发连接信息但不持久化 SDP。
- 六位码是便于邀请的公开房间编号，不是密码。知道码的人可以在开局前加入；重连 / WebSocket 身份另用随机令牌认证。仅给朋友分享。
- 服务检查允许的网页来源、限制 HTTP 操作频率和单连接消息频率、限制消息体长度。Origin 白名单是浏览器来源限制，不能代替完整账号认证；此版本面向小规模亲友对局。
- 对局由房主校验回合、牌型和命令版本。其他玩家只能收到自己的手牌；房主作为裁判持有全局手牌，因此不适合作为公开竞技赛事的防作弊方案。

## 文件职责

| 文件 | 职责 |
| --- | --- |
| `worker.mjs` | Origin、限流、六位房间码、人数、身份认证、WebSocket 信令、锁房 |
| `wrangler.jsonc` | Worker 名称、SQLite Durable Object 绑定、允许的网页来源 |
| `../../metro_wander/room_link.mjs` | 房间 HTTP / WebSocket、自动 WebRTC 配对、心跳重连 |
| `../../metro_wander/room_match.mjs` | 房主裁判、准备开局、命令版本、私有手牌快照、暂停与排名 |
| `../../metro_wander/room_battle.html` | 多人房间和对战入口 |
| `../../metro_wander/room_config.mjs` | 公开服务地址（不是密钥） |

## 本次本地验收记录（2026-12-04）

- 规则、地图、双人兼容、多人裁判、自动配对和五页面控制器测试通过。
- Wrangler 本地运行真实 Worker，HTTP / WebSocket 冒烟测试通过。
- 浏览器验证了建房、二维码 / 邀请链接、加入和成员列表；当前 Chrome 环境未提供 WebRTC，未完成真实设备间的出牌同步验收。
- 还需在部署后的 HTTPS 页面，用同一 Wi-Fi 下 2–5 台实际设备完成入房、准备、轮流出牌、短暂断线恢复与最终排名验收。
- 未执行 Cloudflare 生产部署或 Git 提交 / 推送。
