include 'bot.sigh';

### :brief 小鱼 · AI agent 版
:note AI 可按需执行沙盒命令、发送多条消息，处理完给出最终回复
###

when @get_message(text, nick, qq, msgId, isGroup, groupId, atSelf) {
    let target = if isGroup { f'g:{groupId}' } else { f'p:{qq}' };
    let kind = if isGroup { 'group' } else { 'private' };

    // agent 循环：AI 每轮输出一行指令（SAY|文本 / RUN|命令 / DONE|最终回复）
    // 脚本逐条执行：SAY 发消息、RUN 走沙盒并把输出回喂 AI，DONE 结束。
    let history = f'用户{nick}({qq})在{if isGroup { f"群{groupId}" } else { "私聊" }}发了消息："{text}"';

    for let round = 0; round < 8; round++ {
        let prompt = f'你是 QQ 群助手「小鱼」。根据下面的记录决定下一步，严格输出一行指令（三选一，不要输出任何其他内容，命令与消息里不要有换行）：
SAY|要立即发送给用户的消息文本
RUN|要执行的命令（sh 语法，输出会返回给你）
DONE|不再需要工具时，写给用户的最终回复

过程记录：
{history}';
        // 最后一轮强制写记忆；中间轮 remember=false
        let answer = @ai(prompt, round == 7);
        let head = "";
        let payload = "";
        try {
            head = answer[0..4];
            payload = answer[4..];
        } catch (e) {
            // 输出太短或没按格式 → 当最终回复
            head = "DONE";
            payload = answer;
        };
        if head == "DONE" {
            if payload != "" {
                @send(target, kind, payload, true, msgId, atSelf, qq);
            };
            break;
        } else if head == "SAY|" {
            @send(target, kind, payload, true, msgId, atSelf, qq);
            history = history + f'\n[你已发送]{payload}';
        } else if head == "RUN|" {
            let out = "";
            try {
                out = @exec(payload, 30);
            } catch (e) {
                out = f'命令失败：{e}';
            };
            history = history + f'\n[你执行了命令]{payload}\n[命令输出]{out}';
        } else {
            // 没按格式 → 当最终回复
            @send(target, kind, answer, true, msgId, atSelf, qq);
            break;
        };
    };
    @chat.save(msgId);
};
