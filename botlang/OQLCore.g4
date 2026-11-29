parser grammar OQLCore;
options { language = TypeScript; tokenVocab = OQLLexer; }
import OQLExport;

program : statement* expr? EOF ;
endStatement : ';' ;
statement
	: docComment? importStatement		// 导入
	| docComment? expr endStatement		// 语句（前面可以贴一段文档注释）
	| docComment						// 单独一段文档注释也合法，由前端决定它归属下一条语句
	;
importStatement : KEY_IMPORT STRING endStatement ;

// 文档注释
docComment : DOC_OPEN docContent* DOC_CLOSE ;
docContent : docTag | DOC_TEXT | DOC_EOL ;
docTag
	: DOC_BRIEF | DOC_PARAM | DOC_RETURN | DOC_THROWS | DOC_EXAMPLE | DOC_NOTE
	| DOC_SEE | DOC_AUTHOR | DOC_SINCE | DOC_TODO | DOC_TYPE | DOC_DEPRECATED | DOC_TAG_OTHER
	;
varList : IDENTIFIER (',' IDENTIFIER)* ;

block : BRACE_LL statement* BRACE_LR ;
list : BRACE_ML expr (',' expr)* BRACE_MR ;
argList : BRACE_SL ( expr (',' expr)* )? BRACE_SR ;				// 实参列表（0..n），调用/函数/类共用
paren : BRACE_SL expr BRACE_SR ;								// 1 元括号
pair : BRACE_SL expr ':' expr BRACE_SR ;						// 键值对 (键: 值)；字典 = 键值对列表
tuple : BRACE_SL expr ',' expr (',' expr)* BRACE_SR ;			// 2 元及以上元组
slice : expr (':' expr)? (':' expr)? ;

letExpression : KEY_LET varList ( '=' expr (',' expr)* )? ;			// 变量声明，可只声明不赋值
constExpression : KEY_CONST varList '=' expr (',' expr)* ;			// 常量声明，必须初始化
funcExpression : KEY_FUN argList block ;							// 函数表达式
classExpression : KEY_CLASS argList (':' expr (',' expr)*)? block ;	// 类表达式
returnExpression : KEY_RETURN expr ;								// 返回表达式		
whileExpression : KEY_WHILE expr block ( KEY_ELSE block )? ;							// while 表达式
dowhileExpression : KEY_DO block KEY_WHILE expr ( KEY_ELSE block )? ;					// do-while 表达式
forExpression : KEY_FOR expr? ';' expr? ';' expr? block ( KEY_ELSE block )? ;			// for 表达式
foreachExpression : KEY_FOREACH varList KEY_IN expr block ( KEY_ELSE block )? ;			// foreach 表达式
breakExpression : KEY_BREAK ;			// break 表达式
continueExpression : KEY_CONTINUE ;			// continue 表达式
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
callExpression : IDENTIFIER argList ;

expr
	: expr '.' IDENTIFIER argList?                   # Invoke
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
    // 赋值：优先级最低、右结合
    | <assoc=right> expr ( OP_ASSIGN
                         | OP_ASSIGN_ADD | OP_ASSIGN_SUB | OP_ASSIGN_MUL | OP_ASSIGN_DIV
                         | OP_ASSIGN_EDIV | OP_ASSIGN_MOD | OP_ASSIGN_PMOD | OP_ASSIGN_POW
                         | OP_ASSIGN_BIT_AND | OP_ASSIGN_BIT_OR | OP_ASSIGN_BIT_XOR | OP_ASSIGN_BIT_NEG
                         | OP_ASSIGN_BIT_SL | OP_ASSIGN_BIT_SR | OP_ASSIGN_BIT_USR ) expr   # AssignOperation
    // 表达式
    | letExpression         # LetExpr
	| constExpression       # ConstExpr
	| funcExpression        # FuncExpr
	| classExpression       # ClassExpr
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
	| exportExpression      # ExportExpr
	// 字面量
	| IDENTIFIER                # IdentifierExpr
	| BOOLEAN          			# BoolExpr
	| NULL                      # NullExpr
	| ( '+' | '-' )? NUMBER     # NumberExpr
	| STRING                    # StringExpr
	| pair                      # PairExpr
	| tuple                     # TupleExpr
	| list                      # ListExpr
	| paren                     # ParenExpr
    ;
