lexer grammar OQLLexer;
import OQLNumberLexer, OQLOperatorLexer, OQLKeywordLexer, OQLExportLexer, OQLIdentifierLexer;

BRACE_SL  : '(' ;
BRACE_SR  : ')' ;
BRACE_ML  : '[' ;
BRACE_MR  : ']' ;
BRACE_LL  : '{' ;
BRACE_LR  : '}' ;

fragment ESCAPE : '\\' ( '\'' | '"' | '`' | '\\' | 'n' | 't' ) ;
STRING
	: '\'' ( ESCAPE | ~[\r\n'] )*? '\''
    | '"' ( ESCAPE | ~[\r\n"] )*? '"'
	| '`' ( ESCAPE | ~[`] )*? '`' 
	;

// 布尔字面量定义成单个 token（原来写成 BOOLEAN : TRUE | FALSE，但 TRUE/FALSE 先匹配，
// BOOLEAN 永远产生不出来，parser 里的 BOOLEAN 就永远匹配不到）
BOOLEAN : 'true' | 'false' ;

WS : [ \t\r\n]+ -> channel(HIDDEN) ;
