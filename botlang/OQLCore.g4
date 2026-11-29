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
tryExpression : KEY_TRY block catchClause* finallyClause? ;
catchClause   : KEY_CATCH ( BRACE_SL IDENTIFIER BRACE_SR )? block ;
finallyClause : KEY_FINALLY block ;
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

// ══════════ 表达式分类 ══════════
// 语法位置要接受哪些表达式，用下面这些规则表达；需要放宽的位置直接用 expr。
//
//   literal      仅标量字面量
//   typeRef      类型名，可点分（int、qq.Message）
//   lvalue       可写目标（赋值左侧）：标识符 + 成员/下标链
//   primaryExpr  原子：标识符、调用、各字面量、容器、块、括号、@导出、import、结构体字面量
//   valueExpr    纯计算 = primaryExpr + 全部运算符（不含声明与控制流）
//   declExpr     声明：let / const / fun / class / enum / struct
//   controlExpr  控制流：if / while / do-while / for / foreach / switch / try / return / break / continue
//   expr         = valueExpr | declExpr | controlExpr（任何位置都能用）
//
// 括号 (expr) 里可以放任意表达式，是分类的逃生口。

// —— 表达式 ——
// 所有表达式都有值（包括 if/while/for/try/switch/let/... 这些"语句"形状的东西），
// 所以运算符两侧、条件、return、结构体字段值…一律用 expr，谁都能参与运算：
//     1 + if a { 2 }        ✅      let v = while ... 的返回值
//     条件里也能放任意表达式：if let x = 1 { } 在语法上是合法的（语义由实现层定）。
//
// 少数位置只接受特定"形状"，用下面这些分类规则表达：
//     literal   标量字面量（枚举值）
//     typeRef   类型名（声明/函数返回/类继承）
//     lvalue    可写目标（赋值左侧）
//     declExpr  声明类（供文档与工具识别，做 for 初始化段等用）
//     controlExpr 控制流类（同上）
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
	// 声明与控制流：同样有值，所以也能出现在上面这些运算里
	| letExpression         # LetExpr
	| constExpression       # ConstExpr
	| funcExpression        # FuncExpr
	| classExpression       # ClassExpr
	| enumExpression        # EnumExpr
	| structExpression      # StructExpr
	| returnExpression      # ReturnExpr
	| whileExpression       # WhileExpr
	| dowhileExpression     # DoWhileExpr
	| forExpression         # ForExpr
	| foreachExpression     # ForeachExpr
	| breakExpression       # BreakExpr
	| continueExpression    # ContinueExpr
	| ifelseExpression      # IfElseExpr
	| tryExpression         # TryExpr
	| switchExpression      # SwitchExpr
	| callExpression        # CallExpr
	| structInit            # StructInitExpr
	| importExpression      # ImportExpr
	| exportExpression      # ExportExpr
	// 字面量
	| IDENTIFIER                									# IdentifierExpr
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

// —— 形状分类规则（不参与 expr，只给受限位置用）——
literal     : ( '+' | '-' )? NUMBER | STRING | RAW_STRING | FORMAT_STRING | RAW_FORMAT_STRING | BOOLEAN | NULL ;
typeRef     : IDENTIFIER ( '.' IDENTIFIER )* ;
lvalue      : IDENTIFIER ( '.' IDENTIFIER | BRACE_ML expr BRACE_MR )* ;
declExpr    : letExpression | constExpression | funcExpression | classExpression | enumExpression | structExpression ;
controlExpr : ifelseExpression | whileExpression | dowhileExpression | forExpression | foreachExpression
            | switchExpression | tryExpression | returnExpression | breakExpression | continueExpression ;
