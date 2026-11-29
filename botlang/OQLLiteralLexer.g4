lexer grammar OQLLiteralLexer;

// 数字
fragment DIGITS : [0-9_]+ ;
fragment BIN    : [01_]+ ;
fragment OCT    : [0-7_]+ ;
fragment HEX    : [0-9a-fA-F_]+ ;

fragment DECIMAL
    : DIGITS ( '.' DIGITS? )?
    | '.' DIGITS
    ;
fragment PREFIXED
    : '0' [bB] ( BIN ( '.' BIN? )? | '.' BIN )
    | '0' [oO] ( OCT ( '.' OCT? )? | '.' OCT )
    | '0' [xX] ( HEX ( '.' HEX? )? | '.' HEX )
    ;
NUMBER
    : DECIMAL  ( [eE] [+-]? DIGITS )?
    | PREFIXED ( [pP] [+-]? DIGITS )?
    ;


// 字符串
fragment ESCAPE : '\\' ( '\'' | '"' | '`' | '\\' | 'n' | 't' ) ;
STRING
	: '\'' ( ESCAPE | ~[\r\n'] )*? '\''
    | '"' ( ESCAPE | ~[\r\n"] )*? '"'
	| '`' ( ESCAPE | ~[`] )*? '`' 
	;
STRING_UNCLOSED_S : '\'' ( ESCAPE | ~['] )* EOF ;
STRING_UNCLOSED_D : '"' ( ESCAPE | ~["] )* EOF ;
STRING_UNCLOSED_B : '`' ( ESCAPE | ~[`] )* EOF ;


// 其他
BOOLEAN : 'true' | 'false' ;
NULL    : 'null' ;
