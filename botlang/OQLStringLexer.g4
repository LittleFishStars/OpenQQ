lexer grammar OQLStringLexer;

// 字符串：单引号、双引号、反引号三种写法，支持 \' \" \` \\ \n \t 转义。
fragment ESCAPE : '\\' ( '\'' | '"' | '`' | '\\' | 'n' | 't' ) ;
STRING
	: '\'' ( ESCAPE | ~[\r\n'] )*? '\''
    | '"' ( ESCAPE | ~[\r\n"] )*? '"'
	| '`' ( ESCAPE | ~[`] )*? '`' 
	;

// 未闭合的字符串：以 EOF 兜底（成对但未闭合的都吃到文件末尾）。
// 这三种 token 不被 parser 使用，所以最终会在语法层报一个干净的错误。
STRING_UNCLOSED_S : '\'' ( ESCAPE | ~['] )* EOF ;
STRING_UNCLOSED_D : '"' ( ESCAPE | ~["] )* EOF ;
STRING_UNCLOSED_B : '`' ( ESCAPE | ~[`] )* EOF ;
