parser grammar OQLCore;
options { language = TypeScript; tokenVocab = OQLLexer; }

program : includeStatement* statement* expr? EOF ;		// include 必须在最前面；末尾裸表达式是本程序的值
endStatement : ';' ;
includeStatement : KEY_INCLUDE STRING endStatement ;	// 引入头文件（头文件由另一门语言解析）
statement : expr endStatement ;							// 文档注释在隐藏通道，不参与语法；归属由 AST 构建器决定
var : IDENTIFIER ( ':' typeRef )? ;	// 变量声明：名字: 类型
varList : var (',' var)* ;

labelPrefix : '<' IDENTIFIER '>' ;				// 层标签：<名字> 贴在循环前面，给这一层起名
jumpLabel : '<' ( IDENTIFIER | NUMBER ) '>' ;	// 跳转目标：<名字> 或 <数字>（数字从 0 起，0 = 最内层）

block : BRACE_LL statement* expr? BRACE_LR ;			// 程序段：自带作用域，末尾裸表达式是它的值
list : '$' BRACE_ML (expr ',')* expr? BRACE_MR ;		// 列表 $[a, b, c]
pair : expr ':' expr ;									// 字典里的一项（键: 值）
dict : '$' BRACE_LL (pair ',')* pair? BRACE_LR ;		// 字典 ${k: v, ...}
tuple : '$' BRACE_SL (expr ',')* expr? BRACE_SR ;		// 元组 $(a)、$(a, b, c)，含一元组
paren : BRACE_SL expr BRACE_SR ;						// 括号分组 (x)
slice : expr (':' expr)? (':' expr)? ;

arg : var ('=' expr)? ;	
argList : BRACE_SL (arg ',')* arg? BRACE_SR ;

enumItem : IDENTIFIER ( '=' literal )? ;
enumExpression : KEY_ENUM BRACE_LL (enumItem ',')* enumItem? BRACE_LR ;

structExpression : KEY_STRUCT BRACE_LL ( var endStatement )* BRACE_LR ;
structInit : IDENTIFIER BRACE_ML ( structFieldInit ',' )* structFieldInit? BRACE_MR ;
structFieldInit : IDENTIFIER '=' expr ;

letExpression : KEY_LET varList ( '=' expr (',' expr)* )? ;				// 变量声明，可只声明不赋值
constExpression : KEY_CONST varList '=' expr (',' expr)* ;				// 常量声明，必须初始化
funcExpression : labelPrefix? KEY_FUN argList ( ':' typeRef )? block ;				// 函数表达式
classExpression : KEY_CLASS argList ( ':' typeRef (',' typeRef)* )? block ;	// 类表达式
whileExpression : labelPrefix? KEY_WHILE expr block ( KEY_ELSE block )? ;							// while 表达式
dowhileExpression : labelPrefix? KEY_DO block KEY_WHILE expr ( KEY_ELSE block )? ;					// do-while 表达式
forExpression : labelPrefix? KEY_FOR expr? ';' expr? ';' expr? block ( KEY_ELSE block )? ;			// for 表达式
foreachExpression : labelPrefix? KEY_FOREACH varList KEY_IN expr block ( KEY_ELSE block )? ;		// foreach 表达式
returnExpression : KEY_RETURN expr ;				// 返回表达式
breakExpression : KEY_BREAK jumpLabel? ;			// break 表达式
continueExpression : KEY_CONTINUE jumpLabel? ;		// continue 表达式
ifelseExpression
	: KEY_IF expr block
	( KEY_ELSE KEY_IF expr block )*
	( KEY_ELSE block )?
	;
tryExpression 
	: KEY_TRY block 
	( KEY_CATCH ( BRACE_SL IDENTIFIER BRACE_SR )? block )* 
	( KEY_FINALLY block )? 
	;
switchExpression : KEY_SWITCH expr BRACE_LL switchClause* BRACE_LR ;
switchClause
	: KEY_CASE expr COLON statement*
	| KEY_DEFAULT COLON statement*
	;
callExpression : IDENTIFIER BRACE_SL (expr ',')* expr? BRACE_SR ;	// 函数调用表达式

importExpression : KEY_IMPORT STRING ;	// 导入并返回被导入程序末尾表达式的值

// 对外接口
exportExpression
	: '@' exportName ( '(' ( expr ( ',' expr )* )? ')' )?		// @名字 或 @名字(参数...)
	;
exportName : IDENTIFIER ( '.' IDENTIFIER )*	;


// —— 表达式 ——
// expr 只管「运算 + 赋值」，其它不依赖 expr 的原子表达式全部拆到 atomExpr 下面：
//   declAtom     声明：let / const / fun / class / enum / struct
//   controlAtom  控制流：if / while / do-while / for / foreach / switch / try / return / break / continue
//   dataAtom     数据与调用：标识符、调用、结构体字面量、import/@导出、各字面量、容器、块、括号
// 所有原子都有值，所以运算符两侧、条件、return……一律写 expr 即可。
expr
	: expr '.' IDENTIFIER argList?                  # Invoke
	| expr BRACE_ML ( expr | slice ) BRACE_MR       # Select
	// 运算
	| ( OP_BIT_NEG | OP_LOG_NOT ) expr                                  # PrefixOperation
	| expr ( OP_INC | OP_DEC )                                          # PostfixOperation
	| <assoc=right> expr OP_POW expr                                    # InfixPowOperation
	| expr ( OP_MUL | OP_DIV | OP_EDIV | OP_MOD | OP_PMOD ) expr        # InfixMulDivOperation
	| expr ( OP_ADD | OP_SUB ) expr                                     # InfixAddSubOperation
	| expr ( OP_BIT_SL | OP_BIT_SR | OP_BIT_USR ) expr                  # BitShiftOperation
	| expr ( OP_BIT_AND | OP_BIT_OR | OP_BIT_XOR ) expr                 # BitLogicOperation
	| expr ( OP_LOG_LT | OP_LOG_GT | OP_LOG_LE | OP_LOG_GE ) expr       # LogicCompareOperation
	| expr ( OP_LOG_SEQ | OP_LOG_EQ | OP_LOG_NEQ ) expr                 # LogicEqualOperation
	| expr KEY_IN expr                                                  # InOperation
	| expr OP_LOG_AND expr                                              # LogicAndOperation
	| expr OP_LOG_OR expr                                               # LogicOrOperation
	| <assoc=right> expr QUESTION expr COLON expr                       # TernaryOperation
	// 赋值：优先级最低、右结合；左边必须是可写目标
	| <assoc=right> lvalue ( OP_ASSIGN
	                       | OP_ASSIGN_ADD | OP_ASSIGN_SUB | OP_ASSIGN_MUL | OP_ASSIGN_DIV
	                       | OP_ASSIGN_EDIV | OP_ASSIGN_MOD | OP_ASSIGN_PMOD | OP_ASSIGN_POW
	                       | OP_ASSIGN_BIT_AND | OP_ASSIGN_BIT_OR | OP_ASSIGN_BIT_XOR | OP_ASSIGN_BIT_NEG
	                       | OP_ASSIGN_BIT_SL | OP_ASSIGN_BIT_SR | OP_ASSIGN_BIT_USR ) expr   # AssignOperation
	// 原子
	| atomExpr                                      # Atom
	;

atomExpr
	: declAtom
	| controlAtom
	| dataAtom
	;

declAtom
	: letExpression         # LetExpr
	| constExpression       # ConstExpr
	| funcExpression        # FuncExpr
	| classExpression       # ClassExpr
	| enumExpression        # EnumExpr
	| structExpression      # StructExpr
	;

controlAtom
	: ifelseExpression      # IfElseExpr
	| tryExpression         # TryExpr
	| switchExpression      # SwitchExpr
	| whileExpression       # WhileExpr
	| dowhileExpression     # DoWhileExpr
	| forExpression         # ForExpr
	| foreachExpression     # ForeachExpr
	| returnExpression      # ReturnExpr
	| breakExpression       # BreakExpr
	| continueExpression    # ContinueExpr
	;

dataAtom
	: IDENTIFIER                									# IdentifierExpr
	| callExpression            									# CallExpr
	| structInit                									# StructInitExpr
	| importExpression          									# ImportExpr
	| exportExpression          									# ExportExpr
	| BOOLEAN          												# BoolExpr
	| NULL                      									# NullExpr
	| ( '+' | '-' )? NUMBER     									# NumberExpr
	| ( STRING | RAW_STRING | FORMAT_STRING | RAW_FORMAT_STRING ) 	# StringExpr
	| block                     # BlockExpr
	| dict                      # DictExpr
	| BRACE_SL pair BRACE_SR    # PairExpr
	| tuple                     # TupleExpr
	| list                      # ListExpr
	| paren                     # ParenExpr
	;

// —— 形状分类规则（只给受限位置用）——
literal     : ( '+' | '-' )? NUMBER | STRING | RAW_STRING | FORMAT_STRING | RAW_FORMAT_STRING | BOOLEAN | NULL ;
typeRef     : IDENTIFIER ( '.' IDENTIFIER )* ;
lvalue      : IDENTIFIER ( '.' IDENTIFIER | BRACE_ML expr BRACE_MR )* ;
declExpr    : declAtom ;
controlExpr : controlAtom ;
