parser grammar OQLCommonParser;

// 通用小规则：变量、层标签、类型名、字面量、可写目标、键值对、切片

var : ( IDENTIFIER | MAGIC_NAME ) ( ':' typeRef )? ;	// 变量声明：名字: 类型

varList : var (',' var)* ;

labelPrefix : '<' IDENTIFIER '>' ;				// 层标签：<名字> 贴在循环前面，给这一层起名

jumpLabel : '<' ( IDENTIFIER | NUMBER ) '>' ;	// 跳转目标：<名字> 或 <数字>（数字从 0 起，0 = 最内层）

pair : expr ':' expr ;						// 字典里的一项（键: 值）

slice : expr (':' expr)? (':' expr)? ;

// —— 形状分类规则（只给受限位置用）——
literal     : ( '+' | '-' )? NUMBER | STRING | RAW_STRING | FORMAT_STRING | RAW_FORMAT_STRING | BOOLEAN | NULL ;

typeRef     : IDENTIFIER ( '.' IDENTIFIER )* ;

lvalue      : ( IDENTIFIER | MAGIC_NAME ) ( '.' ( IDENTIFIER | MAGIC_NAME ) | '[' expr ']' )* ;
