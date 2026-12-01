# bots/ — Sigil 脚本模板

正式脚本放在**每个 Bot 自己的目录**：

```
data/bot/bots/<botId>/scripts/<名字>.sig
```

所以脚本属于那个 Bot：它调用 `@ai`、读取/写入记忆时，用的就是这个 Bot 的人设、记忆与 AI 设置；
删除 Bot 时脚本跟着一起消失。

## 怎么加脚本

方式一：WebUI → Bot 编程 → 选中 Bot → **脚本** tab → 上传或直接写 → 保存 →「重启运行时」。

方式二：把本目录的 `.sig` 复制到 `data/bot/bots/<botId>/scripts/`，然后在脚本 tab 里点「重启运行时」。

开启总开关（`config/openqq.json`）：

```json
"sigil": { "enabled": true, "interpreter": "sigil-cpp" }
```

运行时只会为**已启用且带脚本**的 Bot 启动；Bot 没启用或没有 `.sig` 都不会跑。

## 脚本能用的全部外部接口

### 触发器

```sigil
when @get_message(text, nick, qq, msgId, isGroup, groupId, atSelf) { ... };
```

| 参数 | 含义 |
| --- | --- |
| `text` | 消息文本（去掉 @/图片等段后） |
| `nick` | 群名片或昵称 |
| `qq` | 发送者 QQ 号 |
| `msgId` | 消息 ID |
| `isGroup` | 是否群消息 |
| `groupId` | 群号（私聊为 0） |
| `atSelf` | 是否 @ 了机器人 |

### 函数

| 调用 | 说明 |
| --- | --- |
| `@ai(内容)` | 用这个 Bot 的人设 + 记忆调用 AI，返回回复文本 |
| `@memory.set(key, value)` | 写一条 Bot 级笔记 |
| `@memory.get(key)` | 读一条笔记（没有返回空串） |
| `@memory.forget(key)` | 删一条笔记 |
| `@memory.clear()` | 清空当前会话的对话记忆（笔记不动） |
| `@chat.save(msgId)` | 把这条消息存进当前会话记忆（之后 AI 能看到） |
| `@chat.remove(msgId)` | 从会话记忆里删掉这条消息 |
| `@chat.summary()` | 当前会话的摘要（必要时先折叠一次） |
| `@send(目标, 类型, 内容, 是否引用, 引用消息ID, 是否at, at的QQ号)` | 发消息；目标为群号/QQ号，类型 `'group'` / `'private'` |

## 头文件约定

- 文件名固定 `bot.sigh`（脚本里 `include 'bot.sigh'`）
- 第一行可见内容必须是命名空间声明 `#bot`（宿主按它识别外部来源）
- 注释用 `//` 行注释和 `/* */` 块注释（`#` 只用于命名空间）

## 命令沙盒（@exec / 「在沙盒执行」积木）

- 默认关闭，需在「设置」页开启；超时与输出上限也在那里配置
- 命令以 **nobody** 身份在 Bot 专属沙盒目录（`data/sandbox/<botId>/work`）里运行：
  - 能写：只有这个 work 目录（含 work/.tmp）
  - 读不了：`/app/config`、Bot 数据（bot.json / memory.json 都是 root 600）
  - 资源限制：进程数 ≤ 32、CPU 时间 = 超时秒、单文件写入 ≤ 1 MiB
  - 环境变量白名单：PATH / LANG / HOME(=work) / TMPDIR —— 不会透传 QQ Token
  - **网络不受限**（容器 capabilities 拒绝 unshare -n）：命令可以访问外网，写命令时注意
- `@exec(command, timeoutSec)` 返回 stdout；非零退出码抛错（stderr 附在错误信息里）
- 可用命令集：容器镜像里的 busybox 工具 + `node`；没有 python/pip/curl（要 http 请求请用其他方式或自己往 work 里放二进制）

## 并发语义

解释器按 token（会话键）分道：**同一会话严格串行**，**不同会话并发**。
脚本里的全局变量已自动加锁，局部变量每线程独立。
