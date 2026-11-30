# bots/ — Sigil 脚本 Bot

`src/bot/sigil.mjs` 会把 QQ 消息投递给这里的脚本（`sigil-cpp --serve 脚本`）。

## 开启方式

在 `config/openqq.json` 里加：

```json
"sigil": { "enabled": true, "script": "bots/hello.sig", "interpreter": "sigil-cpp" }
```

- `script`：相对于项目根目录的 `.sig` 路径
- `interpreter`：解释器命令，默认走 `PATH`；也可以写绝对路径，例如
  `/home/you/Projects/Sigil/build/sigil-cpp`

## 脚本里能拿到什么

每个消息触发一次：

```sigil
when @message(chat, text, who, nick) { ... };
```

| 参数 | 含义 |
| --- | --- |
| `chat` | 会话键：`g:群号` / `p:用户号`，发消息时原样传回 |
| `text` | 纯文本内容（去掉 @/图片等段） |
| `who` | 发送者 QQ 号 |
| `nick` | 群名片或昵称 |

可以调用的宿主能力：

| 调用 | 作用 |
| --- | --- |
| `@send(chat, text)` | 向该会话发一条文本 |
| `@log(text)` | 写一行日志（终端调试信息里可见） |

## 并发语义

解释器按 `token`（这里就是 `chat`）分道：**同一会话严格串行**（回复顺序不会乱），
**不同会话并发**。脚本里的全局变量已自动加锁，但共享变量本身是并行的串行点。
