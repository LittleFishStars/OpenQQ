# botlang — OQL（OpenQQ Language）语法工作区

本目录用于给 OpenQQ 的 Bot 增加一门**文本编程语言 OQL**，作为 WebUI 里积木编程（`src/bot/blocks.mjs` +
`compile.mjs` + `interpreter.mjs`）的文本化对等物。

## 现状

语法内容源于参考语法，已改动三处：把 `TIE` 前缀统一改名成 `OQL`（文件名、`grammar` 声明、`import` 全部同步）；
按仓库 `.gitattributes` 统一成 LF；**移除 `NEWLINE`，换行不再是语句分隔符**。其余设计尚未改动。

来源：`/home/ylxc/Projects/study/ANTLR/TIE/Antlr`（TIE 语言的 ANTLR 语法，`cp -a` 拷贝）。

## 目录

| 文件 | 作用 |
| --- | --- |
| `OQLCore.g4` | 主语法（parser）：program / statement / expr 及各优先级运算、`let` `fun` `class` `if` `while` `do-while` `return` |
| `OQLLexer.g4` | 组合 lexer：括号、字符串（含转义与反引号原文串）、布尔、标识符、换行；`WS` 丢弃 |
| `OQLNumberLexer.g4` | 数字：二/八/十六进制、小数、科学计数（`e` / `p` 指数） |
| `OQLOperatorLexer.g4` | 运算符：算术、位运算、比较、逻辑、自增自减 |
| `OQLKeywordLexer.g4` | 关键字：`let` `fun` `return` `class` `if` `else` `do` `while` `goto` |

`.antlr/` 是 IDE 的 ANTLR 插件在 `.g4` 内容变化时自动重建的产物目录（实验确认：改内容必重建，仅 `touch` 不会），
已加入 `.gitignore`，不入库；如需彻底不再生成，要在插件设置里关掉自动生成或把输出目录指到 `build/`。

## 名字映射（改动前的一一对应）

| 旧（TIE） | 新（OQL） |
| --- | --- |
| `TIECore.g4` → `grammar TIECore;` | `OQLCore.g4` → `grammar OQLCore;` |
| `TIELexer.g4` | `OQLLexer.g4` |
| `TIENumberLexer.g4` | `OQLNumberLexer.g4` |
| `TIEOperatorLexer.g4` | `OQLOperatorLexer.g4` |
| `TIEKeywordLexer.g4` | `OQLKeywordLexer.g4` |

## 已观察到的语法特征（改之前先记下来）

- **换行不是分隔符**：`NEWLINE` token 已删除，`\r` `\n` 并入 `WS` 的隐藏通道；语句之间只能靠 `;` 分隔，
  `endStatement` 因此简化成 `';'`（原为 `';'? NEWLINE | ';'`），`program` / `block` / `list` / `tuple` / `paren` /
  `varList` / `let` / `class` 里所有的 `NEWLINE*?` 引用也一并删了。
- **表达式式语言**：`let` / `fun` / `class` / `if` / `while` / `return` 全部是 expr 的候选（Python 味），
  语句只是 `expr endStatement`。
- 代码块用 `{}`，列表 `[]`，元组/调用/分组统一用 `()`；`class` 继承用 `: expr, expr { }`。
- `expr [ slice ]` 做下标与切片，`expr . name (args)` 做方法调用。
- 空值/类型系统/异常/Bot 相关宿主 API 目前**都不存在**，这是 OQL 要补的部分。
- `OQLCore.g4` 的 target 现为 `options { language = TypeScript; }`（配合 OpenQQ 的 Node 运行时）；要生成别的目标
  就改这一行，命令行 `-Dlanguage=` 会被它覆盖。

## 已知问题

- **关键字会被 `IDENTIFIER` 吃掉**（实测：`let a = 1;` 里 `let` 的 token 其实是 `IDENTIFIER`，`let` 语句直接解析失败）。
  根因是 ANTLR 的 import 合并顺序：`OQLLexer` 自有的 `IDENTIFIER` 排在 `import` 进来的 `KEY_*` 之前，等长匹配时
  先定义者胜。可用 `java -jar antlr-4.13.2-complete.jar` 生成的 Java 目标 + `TestRig OQLCore program -tokens` 复现。
  修法二选一：① 把 `IDENTIFIER` 挪进单独的 lexer，并把它放到 `import` 列表最后（关键字优先）；② 把关键字规则直接
  写在 `OQLLexer.g4` 的 `IDENTIFIER` 之前，然后删掉 `OQLKeywordLexer.g4`。待定，未动。

## 工具链

- 本机有 `java`（OpenJDK 27）与 `node` v26、`python3`。
- **尚未安装 ANTLR 工具本体**（`antlr4` 命令、antlr jar 都不在 PATH 里）。真正要生成 parser 时再装：
  jar 方式 `curl -O https://www.antlr.org/download/antlr-4.13.2-complete.jar`，或 `npm i -g antlr4`。
- 若最终面向 Node 运行时，`antlr4`（JS target，运行时包名 `antlr4`）/ `antlr4ng` 都能直接生成 JS/TS parser，
  与 OpenQQ 的 `node >= 22` 要求匹配。
