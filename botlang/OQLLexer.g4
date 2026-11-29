lexer grammar OQLLexer;
options { language = TypeScript; }

// 组合 lexer：词法细节都在下面这些分文件里，本文件只放标点、字符串、布尔、空白，
// 以及三种注释。
//
// 注意：文档注释要用 ANTLR 的 lexical mode 才能把 `:tag` 切成独立 token，而 mode 只能定义在
// 独立的 lexer grammar 里（被 import 进来的 lexer 带 mode 会报 "M is not a recognized mode name"）。
// 因此 OQLCore 已改成 parser grammar + `options { tokenVocab = OQLLexer; }`，
// 生成顺序是先 OQLLexer 再 OQLCore。
import OQLNumberLexer, OQLOperatorLexer, OQLKeywordLexer, OQLExportLexer, OQLIdentifierLexer;

BRACE_SL  : '(' ;
BRACE_SR  : ')' ;
BRACE_ML  : '[' ;
BRACE_MR  : ']' ;
BRACE_LL  : '{' ;
BRACE_LR  : '}' ;

// 标点（拆成独立 parser grammar 后，parser 里的 ';' 之类字面量必须有对应 token）
SEMI   : ';' ;
COMMA  : ',' ;
COLON  : ':' ;
ASSIGN : '=' ;
AT     : '@' ;
DOT    : '.' ;

fragment ESCAPE : '\\' ( '\'' | '"' | '`' | '\\' | 'n' | 't' ) ;
STRING
	: '\'' ( ESCAPE | ~[\r\n'] )*? '\''
    | '"' ( ESCAPE | ~[\r\n"] )*? '"'
	| '`' ( ESCAPE | ~[`] )*? '`' 
	;

// —— 注释 ——
// # 行注释：`~[#\r\n]` 保证不会把 ## / ### 的开头当成行注释
LINE_COMMENT  : '#' ( ~[#\r\n] ~[\r\n]* )? -> channel(HIDDEN) ;
// ## ... ## 块注释：`~'#'` 保证不会吃掉 ### 文档注释的开头
BLOCK_COMMENT : '##' ~'#' .*? '##' -> channel(HIDDEN) ;
// 未闭合的块注释没法在这里报错（`'##' .*? EOF` 会因最长匹配把正常块注释和文档注释一起吞掉），
// 它会退化成行注释，属于已知限制。
// ### ... ### 文档注释：切进 DOC_MODE，里面的 :tag 才认得出
DOC_OPEN      : '###' -> pushMode(DOC_MODE) ;

// 布尔字面量定义成单个 token（原来写成 BOOLEAN : TRUE | FALSE，但 TRUE/FALSE 先匹配，
// BOOLEAN 永远产生不出来，parser 里的 BOOLEAN 就永远匹配不到）
BOOLEAN : 'true' | 'false' ;

WS : [ \t\r\n]+ -> channel(HIDDEN) ;

// —— 文档注释内部 ——
// 进来的方式是 ### ，出去靠闭合的 ###（DOC_CLOSE 会 popMode）。
// 这一模式里只认三类东西：`:tag` 特殊标识符、普通文本、换行。
mode DOC_MODE;

DOC_CLOSE : '###' -> popMode ;

// 文档注释里以 : 开头的特殊标识符
DOC_BRIEF      : ':' 'brief' ;
DOC_PARAM      : ':' 'param' ;
DOC_RETURN     : ':' 'return' ;
DOC_THROWS     : ':' 'throws' ;
DOC_EXAMPLE    : ':' 'example' ;
DOC_NOTE       : ':' 'note' ;
DOC_SEE        : ':' 'see' ;
DOC_AUTHOR     : ':' 'author' ;
DOC_SINCE      : ':' 'since' ;
DOC_TODO       : ':' 'todo' ;
DOC_TYPE       : ':' 'type' ;
DOC_DEPRECATED : ':' 'deprecated' ;
// 没登记过的 :tag 也能写，parser 里归到 DOC_TAG_OTHER
DOC_TAG_OTHER  : ':' [\p{Letter}_] [\p{Letter}_0-9]* ;

// 普通文本：不含 # 与 :（: 只在后面不是字母时算文本，例如 12:30）；'#' 只在后面不是 # 时算文本
DOC_TEXT : ( ~[#:\r\n] | ':' ~[\p{Letter}_] | '#' ~'#' )+ ;
DOC_EOL  : [\r\n]+ ;
DOC_WS   : [ \t]+ -> skip ;
