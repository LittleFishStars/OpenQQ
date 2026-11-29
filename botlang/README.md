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
6. 新增 `break` / `continue`，循环 `else` 的「被 break 跳过」语义至此才成立。

其余语言设计尚未改动。

## 目录

| 文件 | 作用 |
| --- | --- |
| `OQLCore.g4` | 主语法（parser）：program / statement / expr 及各优先级运算、`let` `fun` `class` `if` `while` `do-while` `for` `foreach` `break` `continue` `return` |
| `OQLLexer.g4` | 组合 lexer：括号、字符串（含转义与反引号原文串）、布尔、空白；自身不定义关键字和标识符，全部靠 import 引入 |
| `OQLNumberLexer.g4` | 数字：二/八/十六进制、小数、科学计数（`e` / `p` 指数） |
| `OQLOperatorLexer.g4` | 运算符：算术、位运算、比较、逻辑、自增自减 |
| `OQLKeywordLexer.g4` | 关键字：`let` `fun` `return` `class` `if` `else` `do` `while` `for` `foreach` `in` `break` `continue` `goto` |
| `OQLIdentifierLexer.g4` | `IDENTIFIER`，单独成文件只为排在关键字**之后**导入，保证关键字优先（原因见「已修复的问题」） |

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

## 已实测通过的样例

以上全部用 ANTLR 4.13.2 生成 Java 目标、`javac` 编译、`TestRig OQLCore program -tree` 实跑验证：

```
let a = 1;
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
- `fun` 是匿名函数：`let f = fun (x) { ... };`，没有 `fun 名字(...)` 的形式。
- 四条循环规则都带 `( KEY_ELSE block )?`；`else` 只认紧随其后的一对 `{}`，不像 `if` 那样可以接 `else if`。
- `break` / `continue` 也是**表达式**（`breakExpression` / `continueExpression`），所以既能写成语句 `break;`，
  也能出现在任何表达式位置；它们作用于最内层循环，出现在循环之外是**语义错误**，语法层不拦（留给解释器检查）。
- 花括号让 `else` 归属明确：`if a { while b { } else { }; } else { }` 里内层 `else` 属于 `while`、外层属于 `if`，
  ANTLR 生成时无歧义告警（已实测三种嵌套组合）。
- 空值/类型系统/异常/Bot 宿主 API（收发消息、记忆、AI 调用）目前**都不存在**，这是 OQL 要补的部分。
- **暂无注释语法**：`//` 已经是整除了（`OP_EDIV`），写 `// 注释` 只会被当成运算符 + 标识符而报错；`/* */` 也没有定义。
  要支持注释得加 lexer 规则，且行注释不能用 `//`（例如 `#` 或 `--`），待定。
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

## 工具链与自测方法

- 本机有 `java`（OpenJDK 27）与 `node` v26、`python3`；`antlr4` 命令未安装。
- 验证语法最省事的办法（本次用的流程，jar 用完即删）：
  1. `curl -sSLO https://repo1.maven.org/maven2/org/antlr/antlr4/4.13.2/antlr4-4.13.2-complete.jar`
  2. 语法里现为 `language = TypeScript`，要跑 Java 测试就先复制一份 `.g4` 把该行改成 `Java`
  3. `java -jar antlr4-4.13.2-complete.jar -o gen -lib . OQLCore.g4`
  4. `javac -cp antlr4-4.13.2-complete.jar -d gen gen/*.java`
  5. `java -cp antlr4-4.13.2-complete.jar:gen org.antlr.v4.gui.TestRig OQLCore program -tree sample.oql`
- 若最终面向 Node 运行时，`antlr4`（JS target，运行时包名 `antlr4`）/ `antlr4ng` 都能直接生成 JS/TS parser，
  与 OpenQQ 的 `node >= 22` 要求匹配。
