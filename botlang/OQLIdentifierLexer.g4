lexer grammar OQLIdentifierLexer;

// 单独成文件只为排在 OQLKeywordLexer 之后导入：ANTLR 把 import 进来的规则接在引用方自有规则之后，
// IDENTIFIER 放最后才能让 let/for 这类关键字在等长匹配时赢过标识符。
IDENTIFIER : [_\p{Letter}]+ [\p{Letter}_0-9]* ;
