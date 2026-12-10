# 家庭在线对战：一次配置，房间码 / 扫码加入

网页继续使用 GitHub Pages；Cloudflare Worker + SQLite Durable Object 管理房间并通过 WebSocket 定向转发对局消息。无需 WebRTC、STUN、TURN 或路由器设置，支持不同 Wi-Fi、手机流量下的 2–5 人对局。所有设备仍需能够访问网页和 Cloudflare 服务。

游戏裁判保留在房主浏览器。服务不保存游戏手牌，每位家人只收到自己的手牌和公开局面。

## 已部署旧版：这样更新

在项目根目录运行：

```sh
npm run setup:online
```

1. 确认已有网页地址，通常直接回车。
2. 首次启用家庭保护时，按提示输入 **8–128 个字符的家庭口令**，建议用不易猜的字母与数字组合。Wrangler 隐藏输入，将其保存为 Cloudflare Secret `FAMILY_PASSCODE`，不会写进代码、配置文件或二维码。已经设置过则保留原口令。
3. 脚本提示完成后，照常提交到 GitHub，让静态网页更新。所有玩家刷新网页并创建新房间；旧版房间不能接着玩。

**这次必须同时更新 Worker 和网页，仅提交 GitHub 不会更新 Cloudflare Worker。**

首次配置时，脚本也会安装缺少的依赖，必要时打开 Cloudflare 登录页，自动设置允许来源、部署服务、填写公开地址并检查连通性。它不会替你提交或推送 Git。

只核对网页地址，不部署：`npm run setup:online -- --check`。

以后修改口令只需运行：

```sh
npm run setup:family
```

设置后告诉家人新口令即可，无需修改网页。口令不符合长度要求时，服务拒绝创建和加入房间。修改口令不会踢掉已经连接的成员；已签发的座位令牌在房间到期前仍可用于 WebSocket 重连。

## 关闭 VPN 后提示 Failed to fetch

如果同一网页只有开启 VPN 后能连接，而服务地址仍是 `*.workers.dev`，优先排查默认服务域名在当前网络的可达性。这个错误也可能来自 DNS、TLS、跨域或访问拦截；它本身不能证明具体原因。

推荐将房间服务绑定到独立子域名。当前项目可运行：

```sh
npm run setup:online -- --domain metro.xiaochuanmath.world --zone xiaochuanmath.world
```

前提：`xiaochuanmath.world` 已在当前 Cloudflare 账号中作为站点接入，并且状态为 **Active（已激活）**。仅注册 Cloudflare 账号、部署 Worker，或在 GitHub Pages 配了自定义域名，都不代表满足此前提。若域名 DNS 尚未托管到 Cloudflare，需要先在 Cloudflare 添加站点、完整保留原 DNS 记录，再按其提示在域名注册商处更新 Nameserver；不要删除 GitHub Pages 的原网站记录。

- 脚本自动添加 Worker Custom Domain，由 Cloudflare 管理对应 DNS 与证书。不要自己把新子域名 CNAME 到 `workers.dev`；已有同名 DNS 记录时，先确认用途，避免覆盖其他服务。
- 此子域名用于连接服务，原网页继续由 GitHub Pages 提供。家庭口令和房间规则保留。
- 部署后脚本检查新域名 `/health` 和网页来源的 OPTIONS 预检。检查通过才把网页的 `SIGNAL_URL` 改为新地址；若 DNS / 证书尚未生效或当前网络检查失败，保留旧网页地址，稍后重新运行 `npm run setup:online` 即可。已部署的域名配置会保留，后续更新不会回退到 `workers.dev`。
- 成功后提交 GitHub 更新网页，所有玩家刷新并创建新房间。更换服务地址后需要重新输入一次家庭口令。

若出现 `10082: Can’t infer zone from route`，表示 Cloudflare 未能识别该服务域名所属的站点：

1. 在 Cloudflare 的网站 / 域名列表确认 **`xiaochuanmath.world`**（主域名，不是 `metro` 子域名）属于部署 Worker 的同一账号，且状态为 **Active**。
2. 如果没有该站点，先添加主域名；若为 Pending，按控制台提示完成 Nameserver 接入。域名仍可在原注册商管理，不需要转移注册商。迁移 DNS 前保留原 GitHub Pages、邮箱等记录。
3. 如果站点已 Active，使用上面的 `--zone xiaochuanmath.world` 命令明确指定站点；账号不一致时应先选择正确账号，API Token 也需要对应站点的访问权限。

脚本会保存显式站点参数，后续普通部署继续使用；也会保留配置中已有的 `zone_id`。指定 `--zone` 不会自动创建或激活 Cloudflare 站点，也不能绕过账号权限。

日志中的“Successful trigger changes were not rolled back”表示代码或部分触发器可能已在线上更新，自定义域名绑定仍未完成。本地网页地址未切换不代表线上完全没有变化；无需删除 Worker，完成站点接入后重新部署即可。

部署完，在手机 **关闭 VPN** 后打开 `https://metro.xiaochuanmath.world/health`：

1. 能看到 `{"ok":true,"protocol":2,"configured":true}`：再进入游戏建房、加入，并实际出一张牌，验证 WebSocket 通道。
2. 健康页正常、游戏仍失败：检查页面来源是否包含 `www`，是否在 `ALLOWED_ORIGINS`；确认网页连接服务设置显示新域名，并检查 Cloudflare 是否向 API 返回浏览器挑战页。
3. 健康页也打不开：继续检查 DNS、证书和该手机网络的可达性。自定义域名仍使用 Cloudflare 网络，不能保证所有运营商网络可用；需要可靠的中国大陆直连时，再评估可达的服务托管位置。

只检查参数和计划，不部署：`npm run setup:online -- --domain metro.xiaochuanmath.world --check`。

## 给家人的操作

1. 打开“小川地铁漫游 → 朋友对战（2–5 人）”，填写昵称和家庭口令。
2. 房主创建房间，分享 6 位房间码或邀请二维码 / 链接。
3. 家人输入房间码，或扫码打开已填好房间码的网页，输入家庭口令加入。
4. 所有人点击准备，房主开始。每人 8 张，按出完手牌的顺序排名；结束后全员准备可再开一局。

成功输入的口令仅在当前标签页的 `sessionStorage` 中记住。邀请链接、二维码不含口令和座位令牌，新设备需要向家人询问口令。

## 本机验证

两个终端分别运行：

```sh
npm run dev:signal
```

```sh
npm run dev:room
```

打开 `http://127.0.0.1:5174/metro_wander/room_battle.html`，本机页面优先连接本机 Worker，不会误用已配置的线上地址。开发口令为 **`local-family`**（只由 `dev:signal` 的本地命令注入，生产没有默认口令）。使用 2–5 个独立标签页创建和加入房间。

```sh
npm run test:metro
npm run test:signal
```

- `test:metro`：规则、地图、多人排名、真实页面控制器（模拟 DOM）、传输层、手牌隐私、断线恢复、口令校验及部署流程。
- `test:signal`：需先启动本机 Worker；测试真实 HTTP / WebSocket 的口令、来源、身份令牌、五人上限、定向消息隔离、限流、锁房与重连。还运行五个独立客户端的真实传输代码，验证准备、发牌、轮流行动、重复命令过滤、客人和房主网络中断后保留原局面。
- 冒烟测试仅允许本机地址，包含故意发送超大消息和触发限流的测试，不用于线上服务压测。

不要让手机打开电脑的 `127.0.0.1` 地址，它会指向手机自身。实际设备请使用部署后的 HTTPS 网页。至少用一台设备连接 Wi-Fi，另一台关闭 Wi-Fi 使用流量，再测试 4–5 人开局和短暂切后台恢复。

## 简单防滥用措施

- 创建、加入都校验服务器端家庭口令，未配置时拒绝访问；口令只随 HTTPS 请求提交，不放 URL。
- 允许网页来源白名单保留。当前配置允许自定义域名；若也使用 GitHub 默认域名或 `www` 域名，在设置流程中分别添加对应地址。
- 同一 IP 的创建、加入和 WebSocket 握手合计每分钟最多 30 次，错误口令也计入；单连接每 10 秒最多 100 条非自动心跳消息。
- HTTP JSON 请求最多 4,000 字节，WebSocket 消息最多 128 KiB。房间最多 5 人，开局后禁止新成员插队。
- 座位通过随机身份令牌认证；服务器从连接中确定发送者，不能通过消息里的 `from` 冒用房主。
- 客人只能给房主发同步请求或行动指令，房主只能向指定座位发该座位的快照；拒绝跨房间、客人互传、伪造裁判快照和收件人不匹配。
- 房间在创建 12 小时后自动清理，服务只保存成员、锁房状态及到期时间，不持久化对局消息和手牌。

这是亲友使用的轻量保护，不是公共竞技平台或完整抗攻击系统。知道口令和房间码的家人可在开局前加入；房主可以移除占位成员。

## 连接与费用

- 浏览器每 15 秒发送一次心跳，45 秒没有消息后重建连接。服务使用 Durable Objects WebSocket Hibernation 自动心跳响应，减少空闲时的运行时长消耗。
- 网络短暂断开时暂停未完成玩家的操作，重连后同步原局面，不自动重复提交出牌。已完成排名的家人掉线不阻止其余人继续。
- 房主不要刷新或关闭页面：游戏仍只在房主内存里，尚无云端存档和房主迁移。房主网络短断可以恢复，关闭页面后需重新建房。
- 加入者可在原标签页刷新后，用原房间码和口令重新加入恢复座位。清除浏览器数据或换设备不能自动恢复旧身份。
- 家庭每天几局可先使用免费计划并查看用量；配额由账户共享，费用与限制以 Cloudflare 当前控制台为准。不需要额外开通 Realtime TURN。

## 文件职责

| 文件 | 职责 |
| --- | --- |
| `worker.mjs` | 来源、家庭口令、限流、房间、身份、定向转发、自动心跳 |
| `wrangler.jsonc` | Worker 名称、SQLite Durable Object 绑定、允许来源（不含口令） |
| `../../metro_wander/room_link.mjs` | HTTP / WebSocket 在线传输、心跳与重连 |
| `../../metro_wander/room_match.mjs` | 房主裁判、命令版本、私有快照、暂停与排名 |
| `../../metro_wander/room_battle.html` | 家庭房间和对战页面 |
| `../../metro_wander/room_config.mjs` | 公开服务地址（不是密钥） |
| `../../scripts/setup-online.mjs` | 一条命令部署、首次 Secret 配置、回写公开地址 |

## 本次本地验收

- 自动化规则、控制器、传输与配置测试通过。
- 本机真实 Worker 的安全校验与五客户端对局联调通过，包含客人及房主的短暂断网恢复。
- 浏览器双页面验证错误口令、建房、邀请链接加入、准备、发牌、出牌和摸牌同步通过。
- 未执行生产部署、Git 提交或推送。部署后仍需家人用实际 Wi-Fi / 移动网络验收连通性。
