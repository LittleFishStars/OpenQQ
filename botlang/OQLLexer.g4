lexer grammar OQLLexer;
import OQLNumberLexer, OQLOperatorLexer, OQLKeywordLexer;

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

IDENTIFIER : [_\p{Letter}]+ [\p{Letter}_0-9]* ;
NEWLINE : '\r\n' | '\r' | '\n' ;
WS : [ \t\r\n]+ -> channel(HIDDEN) ;