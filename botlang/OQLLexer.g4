lexer grammar OQLLexer;
options { language = TypeScript; }
import OQLNumberLexer, OQLOperatorLexer, OQLKeywordLexer, OQLExportLexer, OQLIdentifierLexer;

BRACE_SL  : '(' ;
BRACE_SR  : ')' ;
BRACE_ML  : '[' ;
BRACE_MR  : ']' ;
BRACE_LL  : '{' ;
BRACE_LR  : '}' ;

// 标点（拆成独立 parser grammar 后，parser 里的 ';' 之类字面量必须有对应 token）
SEMI     : ';' ;
COMMA    : ',' ;
COLON    : ':' ;
QUESTION : '?' ;
AT       : '@' ;
DOT      : '.' ;

fragment ESCAPE : '\\' ( '\'' | '"' | '`' | '\\' | 'n' | 't' ) ;
STRING
	: '\'' ( ESCAPE | ~[\r\n'] )*? '\''
    | '"' ( ESCAPE | ~[\r\n"] )*? '"'
	| '`' ( ESCAPE | ~[`] )*? '`' 
	;

// 注释
LINE_COMMENT  : '#' ( ~[#\r\n] ~[\r\n]* )? -> channel(HIDDEN) ;
BLOCK_COMMENT : '##' ~'#' .*? '##' -> channel(HIDDEN) ;
DOC_OPEN      : '###' -> pushMode(DOC_MODE) ;

BOOLEAN : 'true' | 'false' ;
NULL    : 'null' ;
WS 		: [ \t\r\n]+ -> channel(HIDDEN) ;

// 文档注释内部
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
