parser grammar OQLCore;
options { language = TypeScript; tokenVocab = OQLLexer; }
// OQLLexer 是独立 lexer grammar（文档注释要用 lexical mode，mode 不能靠 import 传进来），
// 所以这里用 tokenVocab 引用它的 token，不再 import 词法。
import OQLExport;

program : statement* expr? EOF ;
endStatement : ';' ;
statement
	: docComment? expr endStatement		// 语句（前面可以贴一段文档注释）
	| docComment						// 单独一段文档注释也合法，由前端决定它归属下一条语句
	;

// 文档注释：### ... ###，内部由 :tag 特殊标识符、普通文本与换行组成
docComment : DOC_OPEN docContent* DOC_CLOSE ;
docContent : docTag | DOC_TEXT | DOC_EOL ;
docTag
	: DOC_BRIEF | DOC_PARAM | DOC_RETURN | DOC_THROWS | DOC_EXAMPLE | DOC_NOTE
	| DOC_SEE | DOC_AUTHOR | DOC_SINCE | DOC_TODO | DOC_TYPE | DOC_DEPRECATED | DOC_TAG_OTHER
	;
varList : IDENTIFIER (',' IDENTIFIER)* ;

block : BRACE_LL statement* BRACE_LR ;
list : BRACE_ML expr (',' expr)* BRACE_MR ;
tuple : BRACE_SL expr (',' expr)* BRACE_SR ;
paren : BRACE_SL expr BRACE_SR ;
slice : expr (':' expr)? (':' expr)? ;

letExpression : KEY_LET varList '=' expr (',' expr)* ;				// 赋值表达式
funcExpression : KEY_FUN tuple block ;								// 函数表达式
classExpression : KEY_CLASS tuple (':' expr (',' expr)*)? block ;	// 类表达式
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
callExpression : IDENTIFIER tuple ;

expr
	: expr '.' IDENTIFIER tuple?                    # Invoke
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
    | expr OP_LOG_AND expr                                              # LogicAndOperation
    | expr OP_LOG_OR expr                                               # LogicOrOperation
    // 表达式
    | letExpression         # LetExpr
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
	| callExpression        # CallExpr
	| exportExpression      # ExportExpr
	// 字面量
	| IDENTIFIER                # IdentifierExpr
	| BOOLEAN          			# BoolExpr
	| ( '+' | '-' )? NUMBER     # NumberExpr
	| STRING                    # StringExpr
	| tuple                     # TupleExpr
	| list                      # ListExpr
	| paren                     # ParenExpr
    ;
