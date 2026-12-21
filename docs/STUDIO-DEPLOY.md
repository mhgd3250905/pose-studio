# Pose Studio 分区部署演练

**R69 历史记录**　2026-12-14 上海部署站主限时私有版，原定试用至北京时间 2026-12-15 22:30，未开放公网。本文保留当时的操作、限制和停用方案。请勿据此推断现时的运行或续期状态。日常编辑见[本地工作台](../README.md#本地运行)，重开试验前核对[在线计划](STUDIO-ONLINE.md)。

## 当时的授权电脑连接步骤

双击桌面「Pose Studio 上海工作室」或项目根目录的 [Open-Pose-Studio-CN.cmd](../Open-Pose-Studio-CN.cmd)。首次设置站主，依次输入邮箱、12 至 128 位密码、重复密码，每步回车，内容不回显。不在聊天中传密码。登录页会自动打开。若设置超时，重新启动快捷方式即可。已有账号不会被覆盖。

浏览器走 `http://127.0.0.71:18971/#studio`。此地址仅本机可用，两台电脑之间的网络传输经 SSH 加密。服务端仅监听 127.0.0.1:8971，没有公开网址。网页使用独立回环地址、固定 Host 与写入来源、Secure 和 HttpOnly 会话。已验证 Chrome。原 V4 端口、浏览器数据和上海作品库相互独立。请在新入口点「云保存」。旧作品按需导入静态文件或分享码。

其他电脑需要独立获准的安全连接，只有账号密码不足以直接访问。不要把管理私钥复制到其他设备。手机只做过窄屏模拟，未开公网或局域网入口。

## 上海私有运行记录

- 截止北京时间 **2026-12-15 22:30**。到点停止 Studio 和本次启动的连接，作品库保留，不自动续期。未保存的编辑不会自动上传。重启主机、网卡计数异常、基线过期或流量保护触发时可能提前暂停。届时先复核余量和资源，禁止只改截止时间。
- 12 月 14 日 22:40，腾讯云显示 299.6 MB / 200 GB，重置为 12 月 17 日 10:10:02。依据[套餐公网出网带宽上限](https://cloud.tencent.com/document/product/1207/44755)，剩余约 59.5 小时按 3 Mbps 全程满速估算约 81 GB。启动按 2 GB 起算，按两倍带宽预留，并要求合计小于 190 GB。此结论只适用于本次核对的套餐和时间范围，不能外推到下一个周期。未购买服务、升级套餐或启用计费项目。
- 上海应用独立放在 `/opt/pose-studio`，Node 24.24.0 仅供本应用使用，发行摘要经官方签名核对。运行 [private-service.sh](../deploy/studio/private-service.sh) 创建临时系统服务 `pose-studio-cn.service`，读取服务草案的资源控制项。动态非特权用户，真实作品放在系统管理的 `/var/lib/pose-studio-cn/owner`，不与版本目录混放。没有启用开机启动。不要用静态服务草案覆盖临时单元，也不要用普通 start 代替。
- 正式服务使用 [private-runner.mjs](../deploy/studio/private-runner.mjs) 验包、核对内核参数和流量基线。版本由上海专用 `selected-id` 指定。本机 `release.mjs show cn` 只显示本机历史演练状态。停用时仅在核对 Description 和安装路径后停止该 Studio 临时单元，不处理共享 Caddy、Docker、其他应用和作品库。新版本需再次验包和核对数据库兼容性，不能回退到不支持专用通道的旧包。
- 临时库在真实 Linux 限制下验证，CPU 配额 500 ms/s，内存高水位 384 MiB、上限 512 MiB，任务上限 48，禁止使用交换空间。通过两个隔离的 Chrome 上下文和真实加密连接完成登录、编辑、云保存、另一端重开及游客拒绝，两端没有浏览器错误。第二端为 390 像素宽的桌面模拟。测试账号和临时库已随测试服务移除。原网关进程号与运行时长连续，未变更域名、网关、防火墙或系统运行时。

## 上海核对结果

12 月 14 日 21:45 左右（北京时间）快照，供评审使用，不能直接用作后续启动基线。

| 核对项 | 实际结果 | 影响 |
| --- | --- | --- |
| 轻量服务器 | 2 核、2 GB、40 GB，根分区可用约 30.8 GiB | 当前磁盘有余量，SSH 非交互环境没有可用的 Node 命令。未安装依赖。 |
| 内存与 CPU | Linux 两次可用内存 1344 和 1370 MiB。控制台近 7 天内存使用率平均 28.64%、最高 29.79%，CPU 平均 1.59%、最高 10.68% | 可优先做隔离验证。监控图为聚合采样，无法证明短时无竞争。 |
| 公网 | 3 Mbps，已用 299.2 MB / 200 GB，约 0.15%。下次重置为 12 月 17 日 10:10:02。近 24 小时出口图最高 0.035 Mbps，近 7 天最高 3.111 Mbps | 出口有过接近标称带宽的高点。不运行线上压测。Studio 现有 1 Mbps 下载限制仍可能与其他业务竞争。 |
| 网关 | Caddy 2.11.7，容器使用宿主网络，配置文件只读挂载。80 和 443 已占用，现有两个站点。未见候选域名和泛域名站点。8971、18971 在核对时未监听 | 复用已有网关的可能性较高。正式变更前要核对挂载与回退步骤，禁止直接替换主配置、重启整机或挤占已有端口。 |
| DNS | 候选域名 `studio.uglyk.site` 当前解析到其他地址 | 不改根域、泛解析和既有站点。域名适用范围、精确记录、证书和站主访问限制另审。 |

[腾讯云计费概述](https://cloud.tencent.com/document/product/1207/44368)说明套餐外出流量按量结算。[流量告警说明](https://cloud.tencent.com/document/product/1207/44569)描述通知机制。控制台可设置告警，未核实到能在计费前对 Studio 单独硬性断流的开关。也不能用整机关机、断网或欠费保护，这会影响同机业务。当前账期余量很大，不代表下个账期安全。保留零新增费用约束。

## 未来公网入口草案（未启用）

当前 `plan cn` 输出 [Caddy 单站点草案](../deploy/studio/cn-preview.caddy)，只绑定 127.0.0.1:18971，转发到 127.0.0.1:8971。浏览器使用无端口的标准 HTTPS 域名，测试连接单独映射。实际证书不随包分发。使用 [Caddy 反向代理](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)限制转发头，[测试全局选项](https://caddyserver.com/docs/caddyfile/options)仅在临时进程里关闭自动 HTTPS、管理接口和持久化。不要把测试全局选项加到共享网关。

本机重跑使用与上海版本匹配的 [Caddy 2.11.7](https://github.com/caddyserver/caddy/releases/tag/v2.11.7)。设置 `STUDIO_CADDY` 和 `STUDIO_OPENSSL` 的可执行文件路径、`STUDIO_RELEASE` 的完整候选包 ID，执行 `node tests/online-cn-gateway.mjs`。脚本使用临时证书和模拟网卡，验证域名、跨来源拒绝、登录、读写、缓存隔离。整机模拟发送量达到 160 GB 时 Studio 返回 503，应用关闭后返回 502，两次模拟邻站均正常。仍须隔离 Linux 环境验证实际资源限制。首轮只考虑站主试用，不开放游客入口。

## 上海站主试用的资源边界

以下为先前的反代试用方案。当时的上海专用版复用资源约束，使用 SSH 连接，未加载 Caddy 片段。

| 项目 | 试用值与处理方式 |
| --- | --- |
| 访问范围 | CN 代理模式只允许站主。未登录可打开中英文登录页。原创作者会话、注册、邀请、找回和访客作品直链均被拒绝。发布只供站主预览，日后开放前需复核已发布项。普通本机模式继续保留邀请功能。 |
| CPU 与内存 | 最多半个 CPU 核，权重 20，进程优先级 nice 10。384 MiB 起回收内存，512 MiB 硬上限，禁用该服务交换空间。V8 老生代 192 MiB，任务上限 48。内存硬上限可能导致服务被终止，不自动重启。 |
| 磁盘与网络 | 独立低权限用户，应用持久写入只开放 `/opt/pose-studio/out/studio-data/cn`，其余安装文件只读。监听回环 8971。Caddy 仅为此站点[限制后端连接](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)至 16，应用最多 24 条连接，一次接收一份工程和一项密码运算。 |
| 试用流量 | 每 UTC 自然月共 128 MiB 成功响应正文，含 2 MiB 未登录入口、16 MiB 作品预览两个子限额。记录随独立审计库保存，重启不重置。下载队列共用 1 Mbps，在传输过程中约每秒复查整机保护。其他业务消耗余量或基线失效会中断队列，写入前预留回执额度。 |
| 供应商与整机 | 仍按供应商实际周期单独核对。整机估算达到 160 GB、缺基线、基线满 24 小时或超过重置点均暂停。错误响应、协议开销、代理和其他业务不受正文限额完全覆盖。禁止以整机断网保护 Studio。 |

[服务草案](../deploy/studio/pose-studio-cn.service) 只针对 Studio，未包含开机启用配置。采用 [systemd 资源控制](https://www.freedesktop.org/software/systemd/man/latest/systemd.resource-control.html) 和 [Linux cgroup v2](https://www.kernel.org/doc/html/latest/admin-guide/cgroup-v2.html)，启动读取内核实际值。非专用服务组、特权身份、缺少或放宽所需 CPU、内存、交换空间、任务限制时拒绝服务。未改变 Caddy 进程的全局限额。控制策略参考 [Caddy 的独立服务](https://github.com/caddyserver/dist) 和 [Grafana 服务隔离](https://github.com/grafana/grafana/blob/main/packaging/rpm/systemd/grafana-server.service)，未引入额外运行依赖。

复测运行 `node tests/online-cn-pilot.mjs`，按上文设置环境后运行 `node --max-old-space-size=192 tests/online-cn-gateway.mjs`。本机测试验证模拟内核值、拒绝异常配置、旧会话、真实 HTTPS 和浏览器、并发加载、断流与重启保留。生产前仍需在独立 Linux 测试环境用临时库和真实网卡核验服务文件、非特权用户、写入边界、内核限额、内存压力、受限保存和邻站。不可直接在共享生产主机压测。

## 旧版 Nginx 演练记录（不用于上海上线）

| 区域 | 候选浏览器地址 | 本机预览 TLS → 应用 | 真实入口待核对 |
| --- | --- | --- | --- |
| 上海 | `https://studio.uglyk.site` | 127.0.0.1 的 18971 → 8971 | 已由上方 Caddy 草案替代。 |
| 硅谷 | `https://studio.uuugk.win` | 127.0.0.1 的 18972 → 8972 | 暂停，现有业务和解析保持不变。 |

旧的 `out/studio-plans/<id>/{cn,global}.preview.conf` 只用于历史回归。上海以 `cn.preview.caddy` 为准。现有 `pose.uuugk.win` 保持不变。

对比了 [Nginx](https://github.com/nginx/nginx) 和 [Caddy](https://github.com/caddyserver/caddy)。早期演练采用 Nginx 单站点片段，可离线检查并指定临时证书，无需引入常驻服务或自动签发。参考 [Nginx 代理指令](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)和 [TLS 模块](https://nginx.org/en/docs/http/ngx_http_ssl_module.html)。代理逐次校验 SNI 与 Host，重写协议和应用 Host，去除外部转发地址，关闭代理缓存、响应缓冲及访问日志。应用只监听回环，限定所属域名及写入来源，登录会话采用 [__Host- Cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie)、Secure、HttpOnly 和 SameSite=Strict。仅同源登录后按权限复核编辑资源的 304 请求。

## 本机打包与核对

在仓库根目录使用 Node 24.15 和现有依赖。以下为 PowerShell 命令，任一步报错即停。预压缩缓存不含用户数据。脚本按文件清单复制，并验证静态姿势为单帧、压缩内容可还原。包不含站主私有示例、旧动画、数据库、流量基线、证书或密钥。

```powershell
npm.cmd run build:online
$id = node deploy/studio/package.mjs build
node deploy/studio/package.mjs verify $id
node deploy/studio/release.mjs plan cn $id
```

上海私有包的清单 SHA-256 为 `f7a300aee671a165bfc9fde6f14fd65661fc833eae7763b4d1e8fede9ffc4440`。目录为 `out/studio-releases/<id>/`，清单列出 458 个文件，共 227,538,818 字节，包含源资源及两种预压缩副本。此为磁盘体积，访客不会整包下载。以独立留存的完整 ID 校验来源和文件内容，摘要没有签名能力。只使用已审核 ID，包及启动工具须由受信任的维护者管理，运行账号只读。不要把整个目录映射为静态网站。

## 可重复测试

`node tests/online-package.mjs` 可独立验证白名单、单帧、损坏、额外文件和重复打包。真实 HTTPS 演练另需可执行的 Nginx、OpenSSL 和 Playwright Chromium。指定 `STUDIO_NGINX`、`STUDIO_OPENSSL` 为两个可执行文件的绝对路径，使用本机 Chrome 时另设 `CHROMIUM_PATH`。执行：

```powershell
$env:STUDIO_RELEASE = $id
node tests/online-https.mjs
```

演练在临时目录复制候选包，生成一天有效的自签证书，只在临时浏览器中信任对应公钥，域名映射仅对本次浏览器有效。请求均指向回环地址。模拟 Linux 网卡读数并使用真实流量保护逻辑。检查两个区域的登录、跨区拒绝、游客权限、压缩和缓存、语言切换、三维编辑器、退出、缺少基线时拒启。临时第二版只增加首页标记，使用相同数据库结构。升级后保存一件作品，回退后重开，故意损坏副本并验证拒绝切换。用同一监听端口的模拟相邻站点验证路由隔离。Windows 测试结果不能代表 Linux 实机容量。

## 版本切换及回退

启动工具为 `deploy/studio/{release,verify,routes}.mjs` 及 `deploy/studio/cn-preview.caddy`，与包分开保管。以下为命令说明，本次只在临时目录演练切换。

| `node deploy/studio/release.mjs` 后接参数 | 行为 |
| --- | --- |
| `show <区>` | 查看当前和前一版本，初始为 off。 |
| `plan <区> <候选ID>` | 验包并输出草案，不改状态。 |
| `activate <区> <候选ID> <预计当前ID或off>` | 校验版本和包内容，独占写锁并原子替换本区的选择记录。 |
| `serve <区>` | 上海调用包内 `start-cn-pilot cn`。旧包不识别试用命令，会拒绝启动。缺少启用版本、数据库、有效整机基线或必要的内核限制时禁止启动。海外启动方式不变，首发不启用。 |
| `rollback <区> <预计当前ID>` | 校验并选回上一版本，首次启用可回到 off。不会停止运行中的进程，也不改数据库。 |

- 区域名只允许 cn 和 global。选择记录为 `out/studio-control/<区>.json`。专用私有数据目录为 `out/studio-data/<区>/`，存放该区 SQLite、配套管理记录、同名流量基线和备份。不要把本机试用库或开发目录整份带到服务器。工具不会自动建站主、初始化数据库、补基线或降级为普通 HTTP。
- 操作前先关闭该区入口，停止该区 Studio 进程并核对备份、数据库兼容性和当前版本。切换后独立启动，检查区域、登录和作品，再按审核范围开放。若失败，保持入口关闭，停该区进程，回退版本并复核。切回 off 时保持停机。遇到遗留写锁先核实操作进程。数据库结构不兼容时暂停，另做恢复演练，不将旧快照覆盖新作品。
- 真实服务前，在隔离 Linux 环境验证专用低权限用户、目录权限、进程内存和 CPU 限制、磁盘、带宽竞争、超额停服及原业务健康检查。基线按[本机说明](STUDIO-LOCAL.md)核对，放在实际服务的私有数据目录，每区独立，最长 24 小时。站主数据的异机恢复另验。

## 未来公网开放条件

上海仍需确认费用保护和共享带宽隔离。应用无法控制其他业务消耗、代理层流量或供应商计量。无法确认就保持关闭。真实 HTTPS、入口访问限制、隐私与模型分发范围、站主真机试用、跨机恢复和实网回退仍待验收。海外不参与此次上线。
