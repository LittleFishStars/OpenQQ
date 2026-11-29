lexer grammar OQLLexer;
options { language = TypeScript; }

// 词法全部集中在本文件：标点、字符串、数字、运算符、关键字、注释、标识符、空白，以及文档注释的 DOC_MODE。
// 顺序有讲究：IDENTIFIER 必须排在关键字（和 BOOLEAN/NULL）之后——ANTLR 在等长匹配时先定义者胜，
// 否则 let/for 这类词会被当成标识符；#命名空间 也必须排在 #行注释 之前。

// —— 标点 ——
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
DOLLAR   : '$' ;
QUESTION : '?' ;
AT       : '@' ;
DOT      : '.' ;

// —— 字符串 ——
fragment ESCAPE : '\\' ( '\'' | '"' | '`' | '\\' | 'n' | 't' ) ;
STRING
	: '\'' ( ESCAPE | ~[\r\n'] )*? '\''
    | '"' ( ESCAPE | ~[\r\n"] )*? '"'
	| '`' ( ESCAPE | ~[`] )*? '`' 
	;

// 未闭合的字符串：同样以 EOF 兜底（成对但未闭合的都吃到文件末尾），
// 这三种 token 不被 parser 使用，所以后续会在语法层报一个干净的错误
STRING_UNCLOSED_S : '\'' ( ESCAPE | ~['] )* EOF ;
STRING_UNCLOSED_D : '"' ( ESCAPE | ~["] )* EOF ;
STRING_UNCLOSED_B : '`' ( ESCAPE | ~[`] )* EOF ;

// —— 数字 ——
fragment BINARY_NUMBER  : '0' [bB] [01_]+ ;
fragment OCTAL_NUMBER   : '0' [oO] [0-7_]+ ;
fragment HEX_NUMBER     : '0' [xX] [0-9a-fA-F_]+ ;
fragment INTEGER        : [0-9_]+ ;
fragment INTEGER_DECIMAL_NUMBER
    : INTEGER '.' INTEGER?
    | '.' INTEGER
    ;
fragment BINARY_DECIMAL_NUMBER
    : BINARY_NUMBER '.' [01_]*
    | '0' [bB] '.' [01_]+
    ;
fragment OCTAL_DECIMAL_NUMBER
    : OCTAL_NUMBER '.' [0-7_]*
    | '0' [oO] '.' [0-7_]+
    ;
fragment HEX_DECIMAL_NUMBER
    : HEX_NUMBER '.' [0-9a-fA-F_]*
    | '0' [xX] '.' [0-9a-fA-F_]+
    ;
fragment INTEGER_NUMBER
    : INTEGER
    | INTEGER_DECIMAL_NUMBER
    ;
fragment OTHER_NUMBER
    : BINARY_NUMBER | BINARY_DECIMAL_NUMBER
    | OCTAL_NUMBER | OCTAL_DECIMAL_NUMBER
    | HEX_NUMBER | HEX_DECIMAL_NUMBER
    ;
fragment SCIENTIFIC_NUMBER
    : INTEGER_NUMBER [eE] [+-]? INTEGER
    | OTHER_NUMBER [pP] [+-]? INTEGER
    ;
NUMBER
    : OTHER_NUMBER
    | INTEGER_NUMBER
    | SCIENTIFIC_NUMBER
    ;

// —— 运算符 ——
OP_ADD  : '+' ;
OP_SUB  : '-' ;
OP_MUL  : '*' ;
OP_DIV  : '/' ;
OP_EDIV : '//' ;
OP_MOD  : '%' ;
OP_PMOD : '%%' ;
OP_POW  : '**' ;

OP_BIT_AND  : '&' ;
OP_BIT_OR   : '|' ;
OP_BIT_XOR  : '^' ;
OP_BIT_NEG  : '~' ;
OP_BIT_SL   : '<<' ;
OP_BIT_SR   : '>>' ;
OP_BIT_USR  : '>>>' ;

OP_LOG_AND  : '&&' ;
OP_LOG_OR   : '||' ;
OP_LOG_NOT  : '!' ;
OP_LOG_EQ   : '==' ;
OP_LOG_SEQ  : '===' ;
OP_LOG_NEQ  : '!=' ;
OP_LOG_GT   : '>' ;
OP_LOG_LT   : '<' ;
OP_LOG_GE   : '>=' ;
OP_LOG_LE   : '<=' ;

OP_INC  : '++' ;
OP_DEC  : '--' ;


OP_ASSIGN   : '=' ;

OP_ASSIGN_ADD   : '+=' ;
OP_ASSIGN_SUB   : '-=' ;
OP_ASSIGN_MUL   : '*=' ;
OP_ASSIGN_DIV   : '/=' ;
OP_ASSIGN_EDIV  : '//=' ;
OP_ASSIGN_MOD   : '%=' ;
OP_ASSIGN_PMOD  : '%%=' ;
OP_ASSIGN_POW   : '**=' ;

OP_ASSIGN_BIT_AND   : '&=' ;
OP_ASSIGN_BIT_OR    : '|=' ;
OP_ASSIGN_BIT_XOR   : '^=' ;
OP_ASSIGN_BIT_NEG   : '~=' ;
OP_ASSIGN_BIT_SL    : '<<=' ;
OP_ASSIGN_BIT_SR    : '>>=' ;
OP_ASSIGN_BIT_USR   : '>>>=' ;

// —— 关键字 ——
KEY_LET     : 'let' ;
KEY_FUN     : 'fun' ;
KEY_RETURN  : 'return' ;
KEY_CLASS   : 'class' ;
KEY_IF      : 'if' ;
KEY_ELSE    : 'else' ;
KEY_DO      : 'do' ;
KEY_WHILE   : 'while' ;
KEY_FOR     : 'for' ;
KEY_FOREACH : 'foreach' ;
KEY_IN      : 'in' ;
KEY_BREAK   : 'break' ;
KEY_CONTINUE: 'continue' ;
KEY_CONST   : 'const' ;
KEY_SWITCH  : 'switch' ;
KEY_CASE    : 'case' ;
KEY_DEFAULT : 'default' ;
KEY_TRY     : 'try' ;
KEY_CATCH   : 'catch' ;
KEY_FINALLY : 'finally' ;
KEY_IMPORT  : 'import' ;
KEY_INCLUDE : 'include' ;

// —— 字面量词 ——
BOOLEAN : 'true' | 'false' ;
NULL    : 'null' ;

// —— 注释 ——
// 注释
LINE_COMMENT  : '#' ( ~[#\r\n] ~[\r\n]* )? -> channel(HIDDEN) ;
BLOCK_COMMENT : '##' ~'#' .*? '##' -> channel(HIDDEN) ;
// 未闭合的块注释：内容里不可能再出现 ## ，所以能一直匹配到文件末尾当注释吞掉
BLOCK_COMMENT_UNCLOSED : '##' ( ~'#' | '#' ~'#' )* '#'? EOF -> channel(HIDDEN) ;
// 文档注释整体放隐藏通道：parser 不消费它，所以贴错位置也不会报错（退化为普通注释），
// 归属由 AST 构建器按「紧贴语句前」判断。DOC_* 仍是独立 token，标签照旧可读。
DOC_OPEN      : '###' -> pushMode(DOC_MODE), channel(HIDDEN) ;

// —— 标识符与空白（IDENTIFIER 放最后，保证关键字优先）——
IDENTIFIER : [_\p{Letter}]+ [\p{Letter}_0-9]* ;
WS         : [ \t\r\n]+ -> channel(HIDDEN) ;

// 文档注释内部
mode DOC_MODE;

DOC_CLOSE : '###' -> popMode, channel(HIDDEN) ;

// 文档注释里以 : 开头的特殊标识符
DOC_BRIEF      : ':' 'brief' -> channel(HIDDEN) ;
DOC_PARAM      : ':' 'param' -> channel(HIDDEN) ;
DOC_RETURN     : ':' 'return' -> channel(HIDDEN) ;
DOC_THROWS     : ':' 'throws' -> channel(HIDDEN) ;
DOC_EXAMPLE    : ':' 'example' -> channel(HIDDEN) ;
DOC_NOTE       : ':' 'note' -> channel(HIDDEN) ;
DOC_SEE        : ':' 'see' -> channel(HIDDEN) ;
DOC_AUTHOR     : ':' 'author' -> channel(HIDDEN) ;
DOC_SINCE      : ':' 'since' -> channel(HIDDEN) ;
DOC_TODO       : ':' 'todo' -> channel(HIDDEN) ;
DOC_TYPE       : ':' 'type' -> channel(HIDDEN) ;
DOC_DEPRECATED : ':' 'deprecated' -> channel(HIDDEN) ;
// 没登记过的 :tag 也能写，parser 里归到 DOC_TAG_OTHER
DOC_TAG_OTHER  : ':' [\p{Letter}_] [\p{Letter}_0-9]* -> channel(HIDDEN) ;

// 普通文本：不含 # 与 :（: 只在后面不是字母时算文本，例如 12:30）；'#' 只在后面不是 # 时算文本
DOC_TEXT : ( ~[#:\r\n] | ':' ~[\p{Letter}_] | '#' ~'#' )+ -> channel(HIDDEN) ;
DOC_EOL  : [\r\n]+ -> channel(HIDDEN) ;
DOC_WS   : [ \t]+ -> skip ;
