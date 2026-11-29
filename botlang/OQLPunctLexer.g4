lexer grammar OQLPunctLexer;

// 括号与标点。parser 里的 ';' '(' 之类字面量都靠这里的同名 token 解析。
BRACE_SL  : '(' ;
BRACE_SR  : ')' ;
BRACE_ML  : '[' ;
BRACE_MR  : ']' ;
BRACE_LL  : '{' ;
BRACE_LR  : '}' ;

SEMI     : ';' ;
COMMA    : ',' ;
COLON    : ':' ;
DOLLAR   : '$' ;
QUESTION : '?' ;
AT       : '@' ;
DOT      : '.' ;
