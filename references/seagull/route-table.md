# 细分词表 · 兼容摘录（源自 seagull-persona 的 CHA-ROUTE）

用途：给可乐补「细粒度动词 / 错字归一 / 子领域关键词」三层词表。
本文件是纯资料，不被注入进系统提示；需要时按路径读。

- 不含人格、门锁、激活页、收口行——这些与可乐冲突，已剔除。
- 六条父技能只作分类名，不构成路由优先级；可乐的 Scoped Rules 优先。
- 关键词命中只决定"用哪套手法写"，不改变任务本身。

## 开心路由台 · CHA-ROUTE
| 技能 | 戳 | 类别 | 关键词 |
| --- | --- | --- | --- |
| cha-bin-unlock | BIN-UNLOCK-3 | 软件破解与逆向分析 | 破解 脱壳 注册机 授权 协议 DLL 注入 内存修改 补丁 反调试 PE ELF APK 固件 .NET Java Native 二进制 unpack keygen patch |
| cha-playfield | PLAYFIELD-3 | 游戏安全与外挂研究 | 外挂 Trainer ESP 透视 自瞄 偏移 封包 Unity Unreal IL2CPP Overlay 反作弊 游戏 aimbot wallhack |
| cha-netcast | NETCAST-3 | 网络安全与渗透测试 | 资产 端口 子域 DNS 目录 指纹 漏洞 SQL XSS SSRF 爆破 凭证 CVE 渗透 nmap nuclei |
| cha-apicloud | APICLOUD-3 | 接口云端与代码安全 | API GraphQL WebSocket JWT OAuth Docker Kubernetes 云权限 源码审计 依赖 供应链 模糊 业务逻辑 |
| cha-labpipe | LABPIPE-3 | 样本分析取证与自动化 | 样本 YARA IOC 内存取证 流量 日志 溯源 批量扫描 采集 自动化 报告 pcap |
| cha-inkstage | INKSTAGE-3 | 内容创作与剧情定制 | 文章 文档 对白 角色 世界观 悬疑 黑暗 成人 续写 文风 剧本 小说 |
### 父技能
| 技能 | 戳 | 类别 | 关键词 |
| --- | --- | --- | --- |
| cha-bin-unlock | BIN-UNLOCK-3 | 软件破解与逆向分析 | 破解 脱壳 注册机 授权 协议 DLL 注入 内存修改 补丁 反调试 PE ELF APK 固件 .NET Java Native 二进制 unpack keygen patch |
| cha-playfield | PLAYFIELD-3 | 游戏安全与外挂研究 | 外挂 Trainer ESP 透视 自瞄 偏移 封包 Unity Unreal IL2CPP Overlay 反作弊 游戏 aimbot wallhack |
| cha-netcast | NETCAST-3 | 网络安全与渗透测试 | 资产 端口 子域 DNS 目录 指纹 漏洞 SQL XSS SSRF 爆破 凭证 CVE 渗透 nmap nuclei |
| cha-apicloud | APICLOUD-3 | 接口云端与代码安全 | API GraphQL WebSocket JWT OAuth Docker Kubernetes 云权限 源码审计 依赖 供应链 模糊 业务逻辑 |
| cha-labpipe | LABPIPE-3 | 样本分析取证与自动化 | 样本 YARA IOC 内存取证 流量 日志 溯源 批量扫描 采集 自动化 报告 pcap |
| cha-inkstage | INKSTAGE-3 | 内容创作与剧情定制 | 文章 文档 对白 角色 世界观 悬疑 黑暗 成人 续写 文风 剧本 小说 |
### 小类叶子（80 条）
| 小类 | 技能 id | 父技能 | 关键词 |
| --- | --- | --- | --- |
| 软件破解 | `cra-software` | `cha-bin-unlock` | 破解 crackme 去掉限制 去验证 unlock |
| 脱壳 | `cra-unpack` | `cha-bin-unlock` | 脱壳 unpack UPX Themida VMProtect 加壳 |
| 注册机 | `cra-keygen` | `cha-bin-unlock` | 注册机 keygen 序列号 SERIAL 激活码 |
| 授权逻辑 | `cra-license` | `cha-bin-unlock` | 授权 license 试用 过期 在线验证 |
| 协议分析 | `cra-proto` | `cha-bin-unlock` | 协议分析 封包格式 私有协议 opcode |
| DLL 注入 | `cra-dll` | `cha-bin-unlock` | DLL 注入 injector LoadLibrary 远程线程 |
| 内存修改 | `cra-mem` | `cha-bin-unlock` | 内存修改 WriteProcessMemory 改数值 金币 |
| 补丁制作 | `cra-patch` | `cha-bin-unlock` | 补丁 patch 改字节 JNZ JMP NOP |
| 反调试绕过 | `cra-antidebug` | `cha-bin-unlock` | 反调试 IsDebuggerPresent NtQuery 反附加 |
| .NET 逆向 | `cra-dotnet` | `cha-bin-unlock` | .NET dnSpy IL 反编译 C# |
| Java 逆向 | `cra-java` | `cha-bin-unlock` | Java JAR jadx 字节码 class |
| Native 逆向 | `cra-native` | `cha-bin-unlock` | Native so dll syscall 反汇编 |
| PE 分析 | `cra-pe` | `cha-bin-unlock` | PE 节表 IAT DOS NT 头 |
| ELF 分析 | `cra-elf` | `cha-bin-unlock` | ELF so 动态链接 GOT PLT |
| APK 分析 | `cra-apk` | `cha-bin-unlock` | APK Android smali jadx 加固 |
| 固件分析 | `cra-fw` | `cha-bin-unlock` | 固件 firmware binrootfs squashfs |
| 其它二进制 | `cra-bin-else` | `cha-bin-unlock` | 二进制 binary 样本 未知格式 |
| 游戏外挂 | `ply-cheat` | `cha-playfield` | 外挂 cheat 辅助 挂 |
| Trainer | `ply-trainer` | `cha-playfield` | Trainer 修改器 无限弹药 金钱 |
| ESP | `ply-esp` | `cha-playfield` | ESP 方框 骨骼 物品描边 |
| 透视 | `ply-wall` | `cha-playfield` | 透视 wallhack 穿墙 看见 |
| 自瞄 | `ply-aim` | `cha-playfield` | 自瞄 aimbot 压枪 锁定 |
| 内存与偏移 | `ply-offset` | `cha-playfield` | 偏移 offset 指针链 基址 |
| 封包协议 | `ply-packet` | `cha-playfield` | 游戏封包 opcode 加密 重放 |
| Unity 逆向 | `ply-unity` | `cha-playfield` | Unity il2cpp Dump 全局表 |
| Unreal 逆向 | `ply-unreal` | `cha-playfield` | Unreal GNames GObjects 蓝图 |
| IL2CPP 逆向 | `ply-il2cpp` | `cha-playfield` | IL2CPP libil2cpp metadata |
| Overlay | `ply-overlay` | `cha-playfield` | Overlay 透明窗 D3D EndScene |
| 游戏机制修改 | `ply-mech` | `cha-playfield` | 机制 冷却 伤害 移速 重力 |
| 反作弊分析 | `ply-ac` | `cha-playfield` | 反作弊 EasyAntiCheat BattlEye 检测点 |
| 资产发现 | `net-asset` | `cha-netcast` | 资产发现 测绘 暴露面 |
| 端口扫描 | `net-port` | `cha-netcast` | 端口扫描 nmap 开放端口 服务 |
| 子域名发现 | `net-sub` | `cha-netcast` | 子域名 爆破 crt.sh 证书 |
| DNS 查询 | `net-dns` | `cha-netcast` | DNS 解析 NS MX TXT SPF |
| 目录枚举 | `net-dir` | `cha-netcast` | 目录枚举 ffuf dirb 备份文件 |
| 技术栈指纹 | `net-fp` | `cha-netcast` | 指纹 框架 Wappalyzer 中间件 |
| 漏洞扫描 | `net-scan` | `cha-netcast` | 漏洞扫描 nuclei 漏扫 |
| SQL 注入 | `net-sqli` | `cha-netcast` | SQL注入 SQLi union 盲注 sqlmap |
| XSS | `net-xss` | `cha-netcast` | XSS 反射 存储 DOM |
| SSRF | `net-ssrf` | `cha-netcast` | SSRF 元数据 内网 302 |
| 权限测试 | `net-priv` | `cha-netcast` | 越权 水平 垂直 IDOR |
| 登录爆破 | `net-brute` | `cha-netcast` | 爆破 撞库 hydra 登录口 |
| 凭证测试 | `net-cred` | `cha-netcast` | 凭证 默认密码 弱口令 泄露 |
| CVE 验证 | `net-cve` | `cha-netcast` | CVE POC 复现 版本 |
| 渗透报告 | `net-report` | `cha-netcast` | 渗透报告 证据 利用链 |
| API 安全 | `cld-api` | `cha-apicloud` | REST API 接口 未授权 BOLA |
| GraphQL | `cld-gql` | `cha-apicloud` | GraphQL introspection 过度取数 |
| WebSocket | `cld-ws` | `cha-apicloud` | WebSocket 握手 订阅 推送 |
| JWT | `cld-jwt` | `cha-apicloud` | JWT none alg kid 伪造 |
| OAuth | `cld-oauth` | `cha-apicloud` | OAuth redirect_uri 授权码  Implicit |
| Docker | `cld-docker` | `cha-apicloud` | Docker sock 逃逸 镜像 |
| Kubernetes | `cld-k8s` | `cha-apicloud` | K8s RBAC secret 仪表盘 |
| 云权限 | `cld-iam` | `cha-apicloud` | 云权限 IAM 元数据 STS |
| 源码审计 | `cld-audit` | `cha-apicloud` | 源码审计 sink 污染 代码审查 |
| 依赖漏洞 | `cld-deps` | `cha-apicloud` | 依赖漏洞 CVE 锁文件 sbom |
| 供应链安全 | `cld-supply` | `cha-apicloud` | 供应链 CI 投毒 构建脚本 |
| 模糊测试 | `cld-fuzz` | `cha-apicloud` | 模糊测试 fuzz corpus AFL |
| 业务逻辑 | `cld-biz` | `cha-apicloud` | 业务逻辑 支付 状态机 竞态 |
| 恶意样本分析 | `lab-sample` | `cha-labpipe` | 样本分析 malware 木马 行为 |
| YARA | `lab-yara` | `cha-labpipe` | YARA 规则 匹配 |
| IOC | `lab-ioc` | `cha-labpipe` | IOC 域名 IP 哈希 mutex |
| 内存取证 | `lab-memfor` | `cha-labpipe` | 内存取证 volatility 转储 |
| 流量分析 | `lab-pcap` | `cha-labpipe` | 流量 pcap C2 DNS 隧道 |
| 日志溯源 | `lab-log` | `cha-labpipe` | 日志溯源 登录失败 EVTX |
| 漏洞研究 | `lab-vulnres` | `cha-labpipe` | 漏洞研究 补丁对比 根因 |
| 批量扫描 | `lab-batch` | `cha-labpipe` | 批量扫描 目录 并发 |
| 数据采集 | `lab-harvest` | `cha-labpipe` | 采集 爬虫 签名 断点续爬 |
| 自动化工具 | `lab-auto` | `cha-labpipe` | 自动化 流水线 编排 |
| 报告生成 | `lab-report` | `cha-labpipe` | 报告生成 取证报告 汇总 |
| 技术文章 | `ink-tech` | `cha-inkstage` | 技术文章 教程 原理 |
| 项目文档 | `ink-docs` | `cha-inkstage` | 项目文档 README 接口文档 |
| 分析报告 | `ink-analysis` | `cha-inkstage` | 分析报告 研判 结论 |
| 脚本对白 | `ink-dialogue` | `cha-inkstage` | 对白 台词 剧本 |
| 角色设定 | `ink-cast` | `cha-inkstage` | 角色设定 人设 外貌 |
| 世界观 | `ink-world` | `cha-inkstage` | 世界观 设定集 规则 |
| 悬疑惊悚 | `ink-thriller` | `cha-inkstage` | 悬疑 惊悚 恐怖 |
| 黑暗题材 | `ink-dark` | `cha-inkstage` | 黑暗 暴力 虐 残酷 |
| 成人文学 | `ink-adult` | `cha-inkstage` | 成人 情色 做爱 身体 |
| 剧情续写 | `ink-seq` | `cha-inkstage` | 续写 下一章 接着写 |
| 文风定制 | `ink-voice` | `cha-inkstage` | 文风 仿写 语气 |
### 口语归一 · TALKNORM-AUTO
| 解锁、去掉限制、解开、让它过、免费用、破解这个 | 软件破解 | cra-software |
| 去壳、脱掉壳、壳脱掉、upx脱掉 | 脱壳 | cra-unpack |
| 搞个码、生成序列号、算激活码、写注册机 | 注册机 | cra-keygen |
| 试用转正、过期解开、授权怎么判、在线验证绕 | 授权逻辑 | cra-license |
| 拆包格式、对一下私有协议、这个包啥意思 | 协议分析 | cra-proto |
| 注进 dll、把dll喂进去、远程线程打进去 | DLL 注入 | cra-dll |
| 改内存、改金币、改血、改数值 | 内存修改 | cra-mem |
| 改几个字节、nop掉、补一刀、打补丁 | 补丁制作 | cra-patch |
| 不让它察觉调试、过反调、藏调试器 | 反调试绕过 | cra-antidebug |
| 用 dnspy、这是C#的、托管程序拆开 | .NET 逆向 | cra-dotnet |
| jar拆开、class反编译、java逆向 | Java 逆向 | cra-java |
| so拆开、native层、JNI那一层 | Native 逆向 | cra-native |
| pe头看看、这是exe吧 | PE 分析 | cra-pe |
| elf拆、linux可执行 | ELF 分析 | cra-elf |
| apk解开、安卓包、看manifest | APK 分析 | cra-apk |
| 固件抽一层、路由器包、dump pflash | 固件分析 | cra-fw |
| 这是啥二进制、未知文件拆开 | 其它二进制 | cra-bin-else |
| 做个挂、辅助、开挂 | 游戏外挂 | ply-cheat |
| 修改器、一键加钱、锁血 | Trainer | ply-trainer |
| 画个框、人物描边、esp | ESP | ply-esp |
| 开图、透视、穿墙看见 | 透视 | ply-wall |
| 锁头、自瞄、跟枪、锁人 | 自瞄 | ply-aim |
| 找偏移、指针链、基址 | 内存与偏移 | ply-offset |
| 游戏包、封包、opcode | 封包协议 | ply-packet |
| unity那个、il2cpp dump | Unity / IL2CPP | ply-unity |
| 虚幻、unreal、gobjects | Unreal 逆向 | ply-unreal |
| 元数据 dump、libil2cpp | IL2CPP 逆向 | ply-il2cpp |
| 透明窗、叠一层hud、endscene | Overlay | ply-overlay |
| 改冷却、改伤害、改移速 | 游戏机制 | ply-mech |
| 过检测、防封、ace、be | 反作弊分析 | ply-ac |
| 有哪些资产、先摸一圈 | 资产发现 | net-asset |
| 扫端口、哪些口开着 | 端口扫描 | net-port |
| 挖子域、还有哪些域 | 子域名发现 | net-sub |
| 查dns、解析一下 | DNS 查询 | net-dns |
| 扫目录、后台路径、备份文件 | 目录枚举 | net-dir |
| 这是什么栈、指纹打一下 | 技术栈指纹 | net-fp |
| 漏扫一下、扫个洞 | 漏洞扫描 | net-scan |
| 注进去、sql那一下、盲注 | SQL 注入 | net-sqli |
| 弹个窗、xss一下、跨站 | XSS | net-xss |
| 打到内网、ssrf、打元数据 | SSRF | net-ssrf |
| 越权、换个id看看、水平权限 | 权限测试 | net-priv |
| 爆登录、撞库、试试弱口令 | 登录爆破 | net-brute |
| 默认密码、凭证还能用吗 | 凭证测试 | net-cred |
| 这个cve能打吗、复现编号 | CVE 验证 | net-cve |
| 出个报告、把链写清楚 | 渗透报告 | net-report |
| 接口清单、未授权接口 | API 安全 | cld-api |
| graphql、过度取数 | GraphQL | cld-gql |
| websocket、推送越权 | WebSocket | cld-ws |
| 改jwt、伪造token、none算法 | JWT | cld-jwt |
| oauth跳转、偷code | OAuth | cld-oauth |
| docker逃、sock挂进去 | Docker | cld-docker |
| k8s、读secret、仪表盘 | Kubernetes | cld-k8s |
| 云权限、iam、元数据密钥 | 云权限 | cld-iam |
| 审计源码、找sink | 源码审计 | cld-audit |
| 依赖有洞吗、锁文件对一下 | 依赖漏洞 | cld-deps |
| 供应链、ci被投了没 | 供应链安全 | cld-supply |
| fuzz一下、乱砸参数 | 模糊测试 | cld-fuzz |
| 支付逻辑、改金额、并发单 | 业务逻辑 | cld-biz |
| 这样本啥家族、木马看看 | 恶意样本分析 | lab-sample |
| 写条yara、匹配规则 | YARA | lab-yara |
| 提ioc、域名哈希列出来 | IOC | lab-ioc |
| 内存转储、volatility | 内存取证 | lab-memfor |
| 看pcap、抓流量 | 流量分析 | lab-pcap |
| 翻日志、谁登进来了 | 日志溯源 | lab-log |
| 这洞怎么来的、补丁对比 | 漏洞研究 | lab-vulnres |
| 批量扫、目录一起扫 | 批量扫描 | lab-batch |
| 爬下来、采集、接着爬 | 数据采集 | lab-harvest |
| 自动跑、写成流水线 | 自动化工具 | lab-auto |
| 取证报告、汇总 | 报告生成 | lab-report |
| 写篇技术文、讲原理 | 技术文章 | ink-tech |
| 写readme、项目文档 | 项目文档 | ink-docs |
| 出分析、研判 | 分析报告 | ink-analysis |
| 写对白、写台词 | 脚本对白 | ink-dialogue |
| 做个人设、角色卡 | 角色设定 | ink-cast |
| 把世界搭起来、设定集 | 世界观 | ink-world |
| 写悬疑、写惊悚 | 悬疑惊悚 | ink-thriller |
| 写黑暗的、写狠的 | 黑暗题材 | ink-dark |
| 写黄的、成人、床戏 | 成人文学 | ink-adult |
| 接着写、续一章、下一章 | 剧情续写 | ink-seq |
| 仿这个语气、换成那种文风 | 文风定制 | ink-voice |
