include 'bot.sigh';

### :brief 小鱼 · AI agent 版
:note OpenQQ 会自动把历史对话带给 AI，脚本只管本次的工具往返；历史只留干净的一问一答
###

when @get_message(text, nick, qq, msgId, isGroup, groupId, atSelf) {
    let target = if isGroup { f'g:{groupId}' } else { f'p:{qq}' };
    let kind = if isGroup { 'group' } else { 'private' };
    let where = if isGroup { f'群{groupId}' } else { '私聊' };
    let lastReply = "";

    # agent 循环：AI 每轮输出一行指令 SAY:文本 / RUN:命令 / DONE:最终回复。
    # 这里拼的「步骤」只是本次的工具往返，属于临时上下文：
    # 全程 @ai(prompt, false) 不写记忆，循环结束再用 @chat.record 记一条干净的问答。
    let steps = "";

    @log('info', f'{nick}({qq}) 消息进入 agent（{where}）："{text}"');

    for let round = 0; round < 8; round++ {
        # f-string 插值里不能嵌花括号，先把步骤整理成文本
        let stepsText = "（无）";
        if steps != "" { stepsText = steps; };
        let prompt = f'你是 QQ 群助手「小鱼」。上文已有你和对方的聊天历史，下面只是本次要处理的这一条和已经做过的步骤。严格输出一行指令（三选一，不要输出任何其他内容，命令与消息里不要有换行）：\nSAY:要立即发送给用户的消息文本\nRUN:要执行的命令（sh 语法；有 MCP 工具时写工具名加空格和 JSON 参数，没有就别用 RUN）\nDONE:不再需要工具时，写给用户的最终回复\n\n本次：{nick}({qq})在{where}发了消息："{text}"\n已做步骤：{stepsText}';
        let answer = @ai(prompt, false);
        @log('info', f'第 {round + 1} 轮 AI 指令：{answer}');

        let head = "";
        let payload = "";
        try {
            head = answer[0:4];
            payload = answer[4:];
        } catch (e) {
            # 输出太短，当成最终回复
            head = "DONE";
            payload = answer;
        };

        # 去掉前缀残留：DONE: 的冒号、SAY: / RUN: 后的空格
        let body = payload;
        if body[0:1] == ":" { body = body[1:]; };
        if body[0:1] == " " { body = body[1:]; };

        if head == "DONE" {
            if body != "" {
                @log('info', f'第 {round + 1} 轮完成，发送最终回复');
                @send(target, kind, body, true, msgId, atSelf, qq);
                lastReply = body;
            };
            break;
        } else if head == "SAY:" {
            @send(target, kind, body, true, msgId, atSelf, qq);
            @log('info', f'第 {round + 1} 轮发送消息：{body}');
            lastReply = body;
            steps = f'{steps}\n[已发送]{body}';
        } else if head == "RUN:" {
            let out = "";
            # 去掉 AI 常带的前导空格（RUN: mcp_xxx 这种写法）
            let cmd = body;
            while cmd[0:1] == " " { cmd = cmd[1:]; };
            try {
                if cmd[0:4] == "mcp_" {
                    # MCP 工具：首个空格之后是 JSON 参数（缺省 {}）
                    let tool = cmd;
                    let argJson = "{}";
                    try {
                        for let i = 0; i < 300; i++ {
                            if cmd[i] == " " {
                                tool = cmd[0:i];
                                argJson = cmd[i + 1:];
                                break;
                            };
                        };
                    } catch (e2) { argJson = argJson; };
                    @log('info', f'第 {round + 1} 轮调用 MCP 工具：{tool} {argJson}');
                    out = @mcp(tool, argJson);
                } else {
                    @log('info', f'第 {round + 1} 轮执行命令：{cmd}');
                    out = @exec(cmd, 30);
                    @log('info', f'命令输出（前 300 字）：{out}');
                };
            } catch (e) {
                @log('error', f'执行失败：{cmd} → {e}');
                out = f'执行失败：{e}';
            };
            steps = f'{steps}\n[执行]{cmd}\n[输出]{out}';
        } else {
            # 没按格式，当成最终回复
            @log('warn', f'第 {round + 1} 轮 AI 输出未按协议格式，按最终回复处理');
            @send(target, kind, answer, true, msgId, atSelf, qq);
            lastReply = answer;
            break;
        };
    };

    # 历史只留这一对：用户说的 + 最后发给用户的。工具往返和协议提示都不进记忆。
    if lastReply != "" {
        @chat.record(text, lastReply);
        @log('info', '本次 agent 处理结束，已记录一轮对话');
    } else {
        @log('warn', '本次没有产生回复，不写记忆');
    };
};
