lexer grammar TIEOperatorLexer;

OP_ADD      : '+' ;
OP_SUB      : '-' ;
OP_MUL      : '*' ;
OP_DIV      : '/' ;
OP_EDIV     : '//' ;
OP_MOD      : '%' ;
OP_PMOD     : '%%' ;
OP_POW      : '**' ;

OP_BIT_AND      : '&' ;
OP_BIT_OR       : '|' ;
OP_BIT_XOR      : '^' ;
OP_BIT_NEG      : '~' ;
OP_BIT_SL       : '<<' ;
OP_BIT_SR       : '>>' ;
OP_BIT_USR      : '>>>' ;

OP_LOG_AND      : '&&' ;
OP_LOG_OR       : '||' ;
OP_LOG_NOT      : '!' ;
OP_LOG_EQ       : '==' ;
OP_LOG_SEQ      : '===' ;
OP_LOG_NEQ      : '!=' | '<>' ;
OP_LOG_GT       : '>' ;
OP_LOG_LT       : '<' ;
OP_LOG_GE       : '>=' ;
OP_LOG_LE       : '<=' ;

OP_INC      : '++' ;
OP_DEC      : '--' ;