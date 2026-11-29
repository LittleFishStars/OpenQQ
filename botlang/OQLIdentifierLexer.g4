lexer grammar OQLIdentifierLexer;

// 单独成文件只是为了排在 OQLKeywordLexer 之后导入：ANTLR 的 import 规则按「先引用者优先」合并，
// 把 IDENTIFIER 放在 import 列表末尾，才能让 let/for 等关键字在等长匹配时赢过标识符。
IDENTIFIER : [_\p{Letter}]+ [\p{Letter}_0-9]* ;
