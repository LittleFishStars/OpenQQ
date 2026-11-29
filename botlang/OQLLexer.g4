lexer grammar OQLLexer;
options { language = TypeScript; }

// 组合 lexer：本文件放标点、字符串、字面量词、注释、空白与文档注释的 DOC_MODE；
// 数字 / 运算符 / 关键字 / 标识符在分片文件里，靠 import 合并 —— 顺序就是优先级：
// 先是本文件自有规则，再按 import 列表的顺序（关键字必须排在 IDENTIFIER 之前）。
import OQLNumberLexer, OQLOperatorLexer, OQLKeywordLexer, OQLIdentifierLexer;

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
