include 'bot.sigh';

### :brief 小鱼 · AI agent 版
:note AI 可按需执行沙盒命令、发送多条消息，处理完给出最终回复
###

when @get_message(text, nick, qq, msgId, isGroup, groupId, atSelf) {
    let target = if isGroup { f'g:{groupId}' } else { f'p:{qq}' };
    let kind = if isGroup { 'group' } else { 'private' };
    let where = if isGroup { f'群{groupId}' } else { '私聊' };

    # agent 循环：AI 每轮输出一行指令 SAY:文本 RUN:命令 DONE:最终回复
    # 脚本逐条执行 SAY 发消息 RUN 走沙盒并把输出回喂 AI DONE 结束
    let history = f'用户{nick}({qq})在{where}发了消息："{text}"';
    @log('info', f'{nick}({qq}) 消息进入 agent（{where}）："{text}"');

    for let round = 0; round < 8; round++ {
        let prompt = f'你是 QQ 群助手「小鱼」。根据下面的记录决定下一步，严格输出一行指令（三选一，不要输出任何其他内容，命令与消息里不要有换行）：\nSAY:要立即发送给用户的消息文本\nRUN:要执行的命令（sh 语法；若要用 MCP 工具则直接写工具名，输出会返回给你）\nDONE:不再需要工具时，写给用户的最终回复\n\n过程记录：\n{history}';
        # 最后一轮强制写记忆 中间轮 remember=false
        let answer = @ai(prompt, round == 7);
        @log('info', f'第 {round + 1} 轮 AI 指令：{answer}');
        let head = "";
        let payload = "";
        try {
            head = answer[0:4];
            payload = answer[4:];
        } catch (e) {
            # 输出太短或没按格式 当最终回复
            head = "DONE";
            payload = answer;
        };
        if head == "DONE" {
            if payload != "" {
                @log('info', f'第 {round + 1} 轮完成，发送最终回复');
                @send(target, kind, payload, true, msgId, atSelf, qq);
            };
            break;
        } else if head == "SAY:" {
            @send(target, kind, payload, true, msgId, atSelf, qq);
            @log('info', f'第 {round + 1} 轮发送消息：{payload}');
            history = history + f'\n[你已发送]{payload}';
        } else if head == "RUN:" {
            let out = "";
            try {
                # MCP 工具（AI 被告知工具名以 mcp_ 开头）走 MCP 调用，其余走沙盒命令
                if payload.len > 4 { };
                if payload[0:4] == "mcp_" {
                    @log('info', f'第 {round + 1} 轮调用 MCP 工具：{payload}');
                    out = @mcp(payload, '{}');
                } else {
                    @log('info', f'第 {round + 1} 轮执行命令：{payload}');
                    out = @exec(payload, 30);
                    @log('info', f'命令输出（前 300 字）：{out}');
                };
            } catch (e) {
                @log('error', f'执行失败：{payload} → {e}');
                out = f'命令失败：{e}';
            };
            history = history + f'\n[你执行了命令]{payload}\n[命令输出]{out}';
        } else {
            # 没按格式 当最终回复
            @log('warn', f'第 {round + 1} 轮 AI 输出未按协议格式，按最终回复处理');
            @send(target, kind, answer, true, msgId, atSelf, qq);
            break;
        };
    };
    @chat.save(msgId);
    @log('info', '本次 agent 处理结束，已写会话记忆');
};
