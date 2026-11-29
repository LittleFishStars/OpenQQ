lexer grammar OQLLexer;

// 组合 lexer：本文件只负责装配，所有规则都在分片文件里。
// import 顺序就是匹配优先级（ANTLR 把 import 进来的规则按列出顺序接在后面），关键几条：
//   · 关键字、BOOLEAN/NULL 必须排在 IDENTIFIER 之前，否则 let/true 会被当标识符；
//   · 注释组内部顺序固定（#行 < ##块 < ###文档，靠最长匹配区分）。
import OQLPunctLexer, OQLStringLexer, OQLNumberLexer, OQLOperatorLexer, OQLCommentLexer,
       OQLLiteralLexer, OQLKeywordLexer, OQLIdentifierLexer, OQLSpaceLexer;
