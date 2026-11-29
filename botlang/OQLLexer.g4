lexer grammar OQLLexer;
import OQLNumberLexer, OQLOperatorLexer, OQLKeywordLexer, OQLIdentifierLexer;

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

TRUE    : 'true' ;
FALSE   : 'false' ;
BOOLEAN : TRUE | FALSE ;

WS : [ \t\r\n]+ -> channel(HIDDEN) ;
