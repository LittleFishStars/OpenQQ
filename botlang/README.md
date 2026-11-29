# botlang — Bot 编程语言（语法工作区）

本目录用于给 OpenQQ 的 Bot 增加一门**文本编程语言**，作为 WebUI 里积木编程（`src/bot/blocks.mjs` +
`compile.mjs` + `interpreter.mjs`）的文本化对等物。

## 现状

目前是参考语法的**原样拷贝**，尚未做任何修改，等待具体设计指示。

来源：`/home/ylxc/Projects/study/ANTLR/TIE/Antlr`（TIE 语言的 ANTLR 语法，`cp -a` 拷贝，逐字节一致）。

## 目录

| 文件 | 作用 |
| --- | --- |
| `TIECore.g4` | 主语法（parser）：program / statement / expr 及各优先级运算、`let` `fun` `class` `if` `while` `do-while` `return` |
| `TIELexer.g4` | 组合 lexer：括号、字符串（含转义与反引号原文串）、布尔、标识符、换行；`WS` 丢弃 |
| `TIENumberLexer.g4` | 数字：二/八/十六进制、小数、科学计数（`e` / `p` 指数） |
| `TIEOperatorLexer.g4` | 运算符：算术、位运算、比较、逻辑、自增自减 |
| `TIEKeywordLexer.g4` | 关键字：`let` `fun` `return` `class` `if` `else` `do` `while` `goto` |
| `.antlr/` | 原工程 IDE 插件生成的产物（C# / Java 混存），仅作参考，**已加入 .gitignore**，不参与构建 |

## 已观察到的语法特征（改之前先记下来）

- **换行有意义**：`NEWLINE` 是独立 token，`WS` 里又包含换行但走 HIDDEN 通道——两者并存，靠 lexer 的最长匹配
  决定换行进哪个 token，实际是「换行既当分隔符又可能被吞」的模糊点，正式设计时要二选一。
- **表达式式语言**：`let` / `fun` / `class` / `if` / `while` / `return` 全部是 expr 的候选（Python 味），
  语句只是 `expr endStatement`。
- 代码块用 `{}`，列表 `[]`，元组/调用/分组统一用 `()`；`class` 继承用 `: expr, expr { }`。
- `expr $[ slice $]` 做下标与切片，`expr . name (args)` 做方法调用。
- 空值/类型系统/异常/Bot 相关宿主 API 目前**都不存在**，这是这门 Bot 语言要补的部分。

## 工具链

- 本机有 `java`（OpenJDK 27）与 `node` v26、`python3`。
- **尚未安装 ANTLR 工具本体**（`antlr4` 命令、antlr jar 都不在 PATH 里）。真正要生成 parser 时再装：
  jar 方式 `curl -O https://www.antlr.org/download/antlr-4.13.2-complete.jar`，或 `npm i -g antlr4`。
- 若最终面向 Node 运行时，`antlr4`（JS target，运行时包名 `antlr4`）/ `antlr4ng` 都能直接生成 JS/TS parser，
  与 OpenQQ 的 `node >= 22` 要求匹配。
