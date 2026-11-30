# bots/ — Sigil 脚本 Bot

`src/bot/sigil.mjs` 会把 QQ 消息投递给这里的脚本（`sigil-cpp --serve 脚本`），
并把脚本里的 `@导出` 落成真实能力。

## 开启方式

在 `config/openqq.json` 里加：

```json
"sigil": { "enabled": true, "script": "bots/hello.sig", "interpreter": "sigil-cpp" }
```

- `script`：相对于项目根目录的 `.sig` 路径
- `interpreter`：解释器命令（默认走 `PATH`，也可写绝对路径）
- `bot`：可选，脚本借用哪个 Bot 的人设/记忆/AI 设置；不写则自动使用（或创建）名为「脚本 Bot」的 Bot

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

会话键（发消息用）：群聊 `f'g:{groupId}'`，私聊 `f'p:{qq}'`。

### 函数

| 调用 | 说明 |
| --- | --- |
| `@ai(内容)` | 用该 Bot 的人设 + 记忆调用 AI，返回回复文本 |
| `@memory.set(key, value)` | 写一条 Bot 级笔记 |
| `@memory.get(key)` | 读一条笔记（没有返回空串） |
| `@memory.forget(key)` | 删一条笔记 |
| `@memory.clear()` | 清空当前会话的对话记忆（笔记不动） |
| `@chat.save(msgId)` | 把这条消息存进当前会话记忆（之后 AI 能看到） |
| `@chat.remove(msgId)` | 从会话记忆里删掉这条消息 |
| `@chat.summary()` | 当前会话的摘要（必要时先折叠一次） |
| `@send(目标, 类型, 内容, 是否引用, 引用消息ID, 是否at, at的QQ号)` | 发消息。目标为群号/QQ号；类型 `'group'` / `'private'` |

## 并发语义

解释器按 token（这里就是会话键）分道：**同一会话严格串行**，**不同会话并发**。
脚本里的全局变量已自动加锁，局部变量每线程独立。
