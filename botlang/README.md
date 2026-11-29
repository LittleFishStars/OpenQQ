# botlang — OQL（OpenQQ Language）语法工作区

本目录用于给 OpenQQ 的 Bot 增加一门**文本编程语言 OQL**，作为 WebUI 里积木编程（`src/bot/blocks.mjs` +
`compile.mjs` + `interpreter.mjs`）的文本化对等物。

## 现状

以 TIE 的 ANTLR 语法（`/home/ylxc/Projects/study/ANTLR/TIE/Antlr`）为起点，已做的改动：

1. `TIE` 前缀统一改名成 `OQL`（文件名、`grammar` 声明、`import` 全部同步），按仓库 `.gitattributes` 统一成 LF；
2. 删除 `NEWLINE` token，**换行不再是语句分隔符**，语句只靠 `;` 分隔；
3. 新增 `for`（三段式）与 `foreach`（`in` 迭代）两种循环；
4. 修掉「关键字被 `IDENTIFIER` 吃掉」的既有缺陷（做法见下文「已修复的问题」）；
5. 四种循环（`while` / `do-while` / `for` / `foreach`）都支持 Python 风格的 `else` 分支；
6. 新增 `break` / `continue`，循环 `else` 的「被 break 跳过」语义至此才成立；
7. 新增对外接口子系统（21 个 `@xxx(...)` 导出调用），单独放在 `OQLExport.g4` + `OQLExportLexer.g4`；
8. 新增三种注释（`#` 行注释 / `## ##` 块注释 / `### ###` 文档注释，文档注释内 `:tag` 是独立 token）。
   为此把 `OQLCore` 从 combined grammar 改成 parser grammar + `tokenVocab`（原因见「语法特征」）；
9. 阶段一语言构造：赋值与复合赋值、`null`、`const`、可省初始化的 `let`、键值对 `(k: v)` 与字典（键值对列表）、
   `in` 运算符、三元 `? :`、`try/catch/finally`、`switch/case/default`、`import`；同时删掉了悬空的 `goto`。

其余语言设计尚未改动。

## 目录

| 文件 | 作用 |
| --- | --- |
| `OQLCore.g4` | 主语法，**parser grammar**（`tokenVocab = OQLLexer`）：program / statement / docComment / expr 及各优先级运算、`let` `fun` `class` `if` `while` `do-while` `for` `foreach` `break` `continue` `return` |
| `OQLLexer.g4` | 独立 **lexer grammar**：括号、标点、字符串、布尔、空白、三种注释，以及文档注释的 `DOC_MODE`；关键字/标识符/数字/运算符/导出名靠 import 引入 |
| `OQLNumberLexer.g4` | 数字：二/八/十六进制、小数、科学计数（`e` / `p` 指数） |
| `OQLOperatorLexer.g4` | 运算符：算术、位运算、比较、逻辑、自增自减 |
| `OQLKeywordLexer.g4` | 关键字：`let` `const` `fun` `return` `class` `if` `else` `do` `while` `for` `foreach` `in` `break` `continue` `switch` `case` `default` `try` `catch` `finally` `import` |
| `OQLIdentifierLexer.g4` | `IDENTIFIER`，单独成文件只为排在关键字**之后**导入，保证关键字优先（原因见「已修复的问题」） |
| `OQLExport.g4` | 对外接口（parser grammar）：21 条 `@xxx(...)` 规则，参数个数在语法层钉死 |
| `OQLExportLexer.g4` | 对外接口的名字 token（`print` `send` `ai` `memory` …） |

`.antlr/` 是 IDE 的 ANTLR 插件在 `.g4` 内容变化时自动重建的产物目录（实验确认：改内容必重建，仅 `touch` 不会），
已加入 `.gitignore`，不入库；如需彻底不再生成，要在插件设置里关掉自动生成或把输出目录指到 `build/`。

## 循环语法（含 Python 风格 `else`）

```
for let i = 0; i < 3; i++ { i; };
for ; i < 3; { i; };
for let i = 0; ; i++ { i; };
foreach x in [1, 2, 3] { x; };
foreach k, v in m { k; };

while a < 3 { a++; } else { 0; };
do { a++; } while a < 3 else { 0; };
for let i = 0; i < 3; i++ { i; } else { 0; };
foreach x in [1, 2, 3] { x; } else { 0; };
```

- `for` 是三段式，三段都是表达式，任一段可省（省掉就只留分号）：`for ; i < 3; { i; };` 省 init 与 update，
  `for let i = 0; ; i++ { i; };` 省条件（= 无条件，interpreter 侧要自己限步数）。
- 初始化段写 `let i = 0` 而不是 `i = 0`——**这门语言目前没有赋值运算符**（`OQLOperatorLexer.g4` 里只有
  `==` `!=` `++` `--`，没有裸 `=`），更新段靠 `i++` / `i--`。
- `foreach` 的变量可多个：`foreach k, v in m { k; };`。
- `for` / `foreach` / `while` / `do-while` 和 `if` 一样是**表达式**（可作值），当语句用时后面要补 `;`，
  因为换行不再是分隔符：`foreach m in [1, 2] { if m > 1 { m; }; };`
- `else` 的语义与 Python 一致：**循环被 `break` 提前结束就跳过 `else`**，正常跑完才执行 `else`；`continue` 不改变这一点。
- `do-while` 的 `else` 写在 `while` 条件**之后**：`do { ... } while cond else { ... };`。

## 声明、赋值与空值

```
let a;                  # 只声明，不赋值
let b = 1;
const N = 10;           # 常量必须初始化
a = 2;                  # 赋值：优先级最低、右结合，所以 a = b = 1 可行
a += 3; a -= 1; a *= 2; a /= 2; a //= 2; a %= 3; a %%= 5; a **= 2;
a &= 1; a |= 2; a ^= 3; a ~= 1; a <<= 1; a >>= 1; a >>>= 1;
obj.name = 2;           # 左值可以是成员访问或下标
arr[0] = 3;
let n = null;
```

赋值只是语法上成立，「左值必须是可写目标」「const 不可再赋值」「null 参与运算时的规则」都留给实现层的语义检查。

## 键值对与字典

键值对写成 `(键: 值)`，**字典就是键值对列表**：

```
let p = ('k': 1);                     # 键值对 → pair 节点
let d = [('a': 1), ('b': 2)];         # 字典 → 只含 pair 的 list
if 'a' in d { @reply('有'); };        # in 用于判断包含
```

三种括号形状靠**元数与分隔符**区分，互不歧义：

| 写法 | 节点 | 说明 |
| --- | --- | --- |
| `(x)` | `paren` | 1 个表达式 |
| `(k: v)` | `pair` | 键值对，用冒号 |
| `(a, b)` / `(a, b, c)` | `tuple` | 2 元及以上，用逗号 |
| `f(a, b)` / `f()` / `fun (x, y)` / `class (A)` | `argList` | 实参/形参/父类列表，0..n 个 |

## 三元与 try / switch / import

```
let label = score > 60 ? 'pass' : 'fail';

try { @ai('hi'); } catch (e) { @print(e); } finally { @log('info', 'done'); };
try { 1; } catch { 0; };              # catch 的参数可省

switch cmd {
    case 'hi':  @reply('hi'); break;
    case 'bye': @reply('bye');
    default:    @reply('?');
};

import 'lib.oql';                     # 路径解析与加载顺序由实现层决定
```

## 注释

| 写法 | 类型 | 说明 |
| --- | --- | --- |
| `# 文字` | 行注释 | 到行尾，丢弃（进隐藏通道） |
| `## ... ##` | 块注释 | 可跨行、不嵌套，丢弃 |
| `### ... ###` | 文档注释 | **保留在语法树里**（`docComment`），内部 `:tag` 是独立 token |

行注释为什么不用 `//`：`//` 已经是整除运算符（`OP_EDIV`）。

文档注释里以 `:` 开头的标识符会切成 `docTag`，已登记的有：

| tag | 用途 | tag | 用途 |
| --- | --- | --- | --- |
| `:brief` | 一句话摘要 | `:note` | 备注 |
| `:param` | 参数说明 | `:see` | 相关引用 |
| `:return` | 返回值说明 | `:author` | 作者 |
| `:throws` | 可能抛出的错误 | `:since` | 起始版本 |
| `:example` | 用法示例 | `:todo` | 待办 |
| `:type` | 类型说明 | `:deprecated` | 废弃说明 |

没登记的 `:名字` 归到 `DOC_TAG_OTHER`，不报错，留给前端自己解释。

位置与边界：

- 可以贴在**任何语句前**（`### ... ###` 后面紧跟语句），解析成该语句的一部分；
- 后面没有语句时单独成句，由前端决定归属下一条语句；
- 除 `:tag` 外都是普通文本：`时间 12:30` 这种冒号后跟数字的写法不会被误认成 tag（`DOC_TEXT` 里 `':' ~[\p{Letter}_]` 兜住）；
- 已知限制：未闭合的 `##` / `###` 得不到精确报错——`##` 会退化成两个行注释，`###` 会一直待在文档模式里直到文件尾才报语法错。

## 对外接口（`@` 导出）

所有与宿主/外界打交道的调用都写成 `@名字(参数...)`，规则在 `OQLExport.g4`，名字 token 在 `OQLExportLexer.g4`。
它们是**表达式**，所以既当语句（`@reply("hi");`）也能取值（`let t = @ai("hi");`）。

| 写法 | 参数个数 | 作用 |
| --- | --- | --- |
| `@print(a, ...)` | 0+ | 输出到控制台/运行日志，返回拼接后的文本 |
| `@log(级别, 内容)` | 2 | 运行日志，级别 `'debug'` `'info'` `'warn'` `'error'` |
| `@reply(内容[, @发送者[, 引用]])` | 1–3 | 回复当前消息，自动定位当前会话 |
| `@send(范围, 号码, 内容)` | 3 | 主动发送，范围 `'private'` / `'group'` |
| `@media(类型, 来源)` | 2 | 类型 `'image'` `'voice'` `'video'` `'file'`，来源可为路径/URL/base64 |
| `@face(编号)` | 1 | QQ 表情 |
| `@poke(范围, 号码)` | 2 | 戳一戳 |
| `@recall(消息ID)` | 1 | 撤回消息 |
| `@mute(群号, 号码, 秒数)` | 3 | 禁言，秒数 `0` = 解除 |
| `@kick(群号, 号码)` | 2 | 踢出群 |
| `@action(动作名, 参数)` | 2 | 兜底到任意 OneBot 动作（对应 90+ 动作清单） |
| `@ai(提示[, 记住对话[, 系统提示]])` | 1–3 | 询问 AI，返回文本 |
| `@ai_reply(提示[, 记住对话[, 引用]])` | 1–3 | 让 AI 生成回复并直接发出 |
| `@memory(范围, 键)` | 2 | 读记忆，范围 `'chat'`（当前会话）/ `'bot'`（整个 Bot） |
| `@remember(范围, 键, 值)` | 3 | 写记忆 |
| `@forget(范围, 键)` | 2 | 删除一条记忆 |
| `@clear_memory(范围)` | 1 | 清空该范围的全部记忆 |
| `@event(字段)` | 1 | 当前事件字段：`'text'` `'sender_id'` `'sender_name'` `'group_id'` `'self_id'` `'message_id'` `'args'` |
| `@flag(特征)` | 1 | 当前消息特征：`'group'` `'private'` `'mentioned'` `'image'`，返回布尔 |
| `@time(部分)` | 1 | `'hour'` `'minute'` `'weekday'` `'date'` `'clock'` |
| `@stop()` | 0 | 停止本次运行 |

约定：

- 参数个数在**语法层**校验，写少了/写多了是解析错误；参数类型与取值范围（`'group'` 之类字面量）留给运行期。
- 名字是**独立 token**，所以这些词不能再当变量名（`let print = 1;` 会解析失败）。换来的是写错接口名在解析期就报错。
- 加接口 = 两处：`OQLExportLexer.g4` 加一行名字，`OQLExport.g4` 加一条带参数个数的规则（再在运行期实现）。

## 已实测通过的样例

以上全部用 ANTLR 4.13.2 生成 Java 目标、`javac` 编译、`TestRig OQLCore program -tree` 实跑验证：

```
### :brief 示例程序
:note 覆盖循环、循环 else、break/continue、导出调用与三种注释
###
let a = 1;            # 行注释
## 块注释也可以
   跨行写 ##
let f = fun (x) { return x + 1; };
for let i = 0; i < 3; i++ { i; };
for ; i < 3; { i; };
foreach x in [1, 2, 3] { x; };
foreach k, v in m { k; };
while a < 10 { a++; };
if a < 2 { a; } else { 0; };
while a < 3 { a++; } else { 0; };
do { a++; } while a < 3 else { 0; };
for let i = 0; i < 3; i++ { i; } else { 0; };
foreach x in [1, 2] { x; } else { 0; };
foreach x in [1, 2] { if x > 1 { break; }; } else { 0; };
foreach x in [1, 2] { if x < 2 { continue; }; };
let total = 0;
foreach x in [1, 2] { total += x; };
let d = [('a': 1), ('b': 2)];
let label = 'a' in d ? 'has' : 'none';
try { @print(label); } catch (e) { 0; };
switch label { case 'has': @print(total); default: 0; };
let text = @event('text');
if @flag('mentioned') { let ans = @ai(text); @reply(ans, true, true); };
@remember('chat', 'last', text);
@print('debug', @memory('chat', 'last'));
@stop();
```

反例（应当解析失败）：`1⏎2`（换行不再分隔语句）、`for i in x { }`（for 必须三段分号）、
`foreach x [1] { }`（缺 `in`）、`fun f(x) { }`（`fun` 是匿名函数，写成 `let f = fun (x) { };`）。

## 名字映射（改动前的一一对应）

| 旧（TIE） | 新（OQL） |
| --- | --- |
| `TIECore.g4` → `grammar TIECore;` | `OQLCore.g4` → `grammar OQLCore;` |
| `TIELexer.g4` | `OQLLexer.g4` |
| `TIENumberLexer.g4` | `OQLNumberLexer.g4` |
| `TIEOperatorLexer.g4` | `OQLOperatorLexer.g4` |
| `TIEKeywordLexer.g4` | `OQLKeywordLexer.g4` |
| （原 `OQLLexer.g4` 内的 `IDENTIFIER`） | `OQLIdentifierLexer.g4`（新增） |

## 语法特征与约束

- **换行不是分隔符**：`NEWLINE` token 已删除，`\r` `\n` 并入 `WS` 隐藏通道；`endStatement` 简化成 `';'`，
  `program` / `block` / `list` / `tuple` / `paren` / `varList` / `let` / `class` 里的 `NEWLINE*?` 引用全部删掉。
- **表达式式语言**：`let` / `fun` / `class` / `if` / `while` / `do-while` / `for` / `foreach` / `return` 都是 expr 的候选，
  语句只是 `expr endStatement`。
- 代码块用 `{}`，列表 `[]`，元组/调用/分组统一用 `()`；`class` 继承用 `: expr, expr { }`。
- `expr [ slice ]` 做下标与切片，`expr . name (args)` 做方法调用。
- `fun` 是匿名函数：`let f = fun (x) { ... };`，没有 `fun 名字(...)` 的形式（用户明确不需要具名函数）。
- 赋值是 `expr` 里优先级最低、右结合的候选；`? :` 在它之上，`in` 与比较运算同级。
- `in` 是二元运算符，和 `foreach ... in ...` 不冲突：`foreach` 后面是 `varList KEY_IN expr`。
- `@xxx(...)` 导出是**表达式**（`# ExportExpr`），不再是单独的语句规则：这样 `let t = @ai(...)` 才写得出来，
  而 `@print(...);` 这种语句形态由「表达式 + `;`」自动覆盖，不必再有一条只在语句位置生效的规则。
- 四条循环规则都带 `( KEY_ELSE block )?`；`else` 只认紧随其后的一对 `{}`，不像 `if` 那样可以接 `else if`。
- `break` / `continue` 也是**表达式**（`breakExpression` / `continueExpression`），所以既能写成语句 `break;`，
  也能出现在任何表达式位置；它们作用于最内层循环，出现在循环之外是**语义错误**，语法层不拦（留给解释器检查）。
- 花括号让 `else` 归属明确：`if a { while b { } else { }; } else { }` 里内层 `else` 属于 `while`、外层属于 `if`，
  ANTLR 生成时无歧义告警（已实测三种嵌套组合）。
- 空值/类型系统/异常/Bot 宿主 API（收发消息、记忆、AI 调用）目前**都不存在**，这是 OQL 要补的部分。
- **词法与语法已拆开**：`OQLCore` 是 parser grammar（`tokenVocab = OQLLexer`），`OQLLexer` 是独立 lexer grammar。
  原因是文档注释的 `:tag` 必须靠 ANTLR 的 lexical mode 切词，而 mode 只能定义在独立的 lexer grammar 里——
  `import` 进来的 lexer 带 mode 会直接报 `M is not a recognized mode name`（实测）。生成顺序因此变成先 lexer 后 parser。
- `OQLCore.g4` 的 target 现为 `options { language = TypeScript; }`（配合 OpenQQ 的 Node 运行时）；要生成别的目标
  就改这一行，命令行 `-Dlanguage=` 会被它覆盖。

## 已修复的问题：关键字被 `IDENTIFIER` 吃掉

原状：`let a = 1;` 里 `let` 的 token 是 `IDENTIFIER` 而非 `KEY_LET`，所有带关键字的程序都解析失败。
根因是 ANTLR 的 import 合并顺序——**引用方自己写的规则排在 import 进来的规则之前**，等长匹配时先定义者胜，
而 `IDENTIFIER` 原先就写在 `OQLLexer.g4` 里，`KEY_*` 是 import 来的。

修法（本次采用）：把 `IDENTIFIER` 挪进独立的 `OQLIdentifierLexer.g4`，并放到 `import` 列表**最后**：

```
import OQLNumberLexer, OQLOperatorLexer, OQLKeywordLexer, OQLIdentifierLexer;
```

实测 token 流：`for foreach in let` → `'for'` `'foreach'` `'in'` `'let'`，全部是关键字；
`let a = 1;`、`if ... else ...`、`while ...`、`fun (x) {...}` 均能正常解析。

## 已修复的问题：布尔字面量永远匹配不到

原状：`OQLLexer.g4` 写的是 `TRUE : 'true' ; FALSE : 'false' ; BOOLEAN : TRUE | FALSE ;`，而 parser 引用的是 `BOOLEAN`。
lexer 规则按定义顺序匹配，`true` 永远先被 `TRUE` 吃掉，`BOOLEAN` 根本产不出来，
于是 `let b = true;`、`@print(true)` 都报 `no viable alternative`。修法：布尔只留一个 token ——
`BOOLEAN : 'true' | 'false' ;`，删掉 `TRUE` / `FALSE`。

## 工具链与自测方法

- 本机有 `java`（OpenJDK 27）与 `node` v26、`python3`；`antlr4` 命令未安装。
- 验证语法最省事的办法（本次用的流程，jar 用完即删）。**注意是两步生成，先 lexer 后 parser**：
  1. `curl -sSLO https://repo1.maven.org/maven2/org/antlr/antlr4/4.13.2/antlr4-4.13.2-complete.jar`
  2. 两个文件里现为 `language = TypeScript`，要跑 Java 测试就先复制一份把 `TypeScript` 改成 `Java`
     （`OQLLexer.g4` 的 `options { language = ... }` 与 `OQLCore.g4` 的 `tokenVocab` 那行都要改）
  3. `java -jar antlr4-4.13.2-complete.jar -o gen -lib . OQLLexer.g4`（产出 `OQLLexer.java` 与 `OQLLexer.tokens`）
  4. `java -jar antlr4-4.13.2-complete.jar -o gen -lib . OQLCore.g4`（靠上一步的 `.tokens` 解析 tokenVocab）
  5. `javac -cp antlr4-4.13.2-complete.jar -d gen gen/*.java`
  6. 自定义驱动（`TestRig` 不再适用：它按 `<Grammar>Lexer` 找词法类，而这套里词法类叫 `OQLLexer`）：
     `OQLLexer lexer = new OQLLexer(CharStreams.fromString(src));`
     `OQLCore parser = new OQLCore(new CommonTokenStream(lexer));`
     然后 `parser.program()` 拿树，`Trees.toStringTree(tree, parser)` 打印。
- 若最终面向 Node 运行时，`antlr4`（JS target，运行时包名 `antlr4`）/ `antlr4ng` 都能直接生成 JS/TS parser，
  与 OpenQQ 的 `node >= 22` 要求匹配。
