grammar OQLCore;
import OQLLexer;
options { language = TypeScript; }

program : statement* expr? EOF ;
endStatement : ';' ;
statement : expr endStatement ;
varList : IDENTIFIER (',' IDENTIFIER)* ;

block : BRACE_LL statement* BRACE_LR ;
list : BRACE_ML expr (',' expr)* BRACE_MR ;
tuple : BRACE_SL expr (',' expr)* BRACE_SR ;
paren : BRACE_SL expr BRACE_SR ;
slice : expr (':' expr)? (':' expr)? ;

letExpression : KEY_LET varList '=' expr (',' expr)* ;
funcExpression : KEY_FUN tuple block ;
classExpression : KEY_CLASS tuple (':' expr (',' expr)*)? block ;
returnExpression : KEY_RETURN expr ;
whileExpression : KEY_WHILE expr block ;
dowhileExpression : KEY_DO block KEY_WHILE expr ;
// for：三段式，任一段都可省略（C 风格）；init/update 也是表达式，所以可写 `let i = 0` 或 `i++`
forExpression : KEY_FOR expr? ';' expr? ';' expr? block ;
foreachExpression : KEY_FOREACH varList KEY_IN expr block ;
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
	| ifelseExpression      # IfElseExpr
	| callExpression        # CallExpr
	// 字面量
	| IDENTIFIER                # IdentifierExpr
	| ( TRUE | FALSE )          # BoolExpr
	| ( '+' | '-' )? NUMBER     # NumberExpr
	| STRING                    # StringExpr
	| tuple                     # TupleExpr
	| list                      # ListExpr
	| paren                     # ParenExpr
    ;
