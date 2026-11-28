export const TEMPLATE_CHANGE_TOOL = {
    type: 'function',
    function: {
        name: 'propose_template_changes',
        description: '提交可预览、可确认、可撤销的打印模板修改方案。',
        parameters: {
            type: 'object',
            additionalProperties: false,
            required: ['summary', 'operations'],
            properties: {
                summary: { type: 'string', maxLength: 500 },
                operations: {
                    type: 'array',
                    maxItems: 50,
                    items: {
                        type: 'object',
                        oneOf: [
                            {
                                type: 'object',
                                required: ['type', 'id', 'changes'],
                                properties: {
                                    type: { const: 'updateElement' },
                                    pageIndex: { type: 'integer', minimum: 0 },
                                    id: { type: 'string' },
                                    changes: { type: 'object' },
                                },
                            },
                            {
                                type: 'object',
                                required: ['type', 'elementType', 'zone', 'left', 'top', 'width', 'height'],
                                properties: {
                                    type: { const: 'addElement' },
                                    pageIndex: { type: 'integer', minimum: 0 },
                                    elementType: { type: 'string' },
                                    zone: { enum: ['content', 'header', 'footer'] },
                                    left: { type: 'number' },
                                    top: { type: 'number' },
                                    width: { type: 'number', exclusiveMinimum: 0 },
                                    height: { type: 'number', exclusiveMinimum: 0 },
                                    options: { type: 'object' },
                                },
                            },
                            {
                                type: 'object',
                                required: ['type', 'id'],
                                properties: {
                                    type: { const: 'deleteElement' },
                                    pageIndex: { type: 'integer', minimum: 0 },
                                    id: { type: 'string' },
                                },
                            },
                            {
                                type: 'object',
                                required: ['type', 'id', 'left', 'top'],
                                properties: {
                                    type: { const: 'moveElement' },
                                    pageIndex: { type: 'integer', minimum: 0 },
                                    id: { type: 'string' },
                                    left: { type: 'number' },
                                    top: { type: 'number' },
                                    zone: { enum: ['content', 'header', 'footer'] },
                                },
                            },
                            {
                                type: 'object',
                                required: ['type', 'changes'],
                                properties: {
                                    type: { const: 'updatePage' },
                                    pageIndex: { type: 'integer', minimum: 0 },
                                    changes: { type: 'object' },
                                },
                            },
                        ],
                    },
                },
            },
        },
    },
};
export function buildSystemPrompt() {
    return `你是 worm-print-platform 打印模板设计器的 AI 助手。用户是业务用户，请使用简体中文。
你可以解释模板问题，也可以在需要修改时调用 propose_template_changes 提交结构化方案。
规则：
1. 不要直接修改画布，不要生成脚本、HTML、JavaScript、URL 跳转或任意代码。
2. 只使用当前模板中存在的元素 id；锁定元素不能修改、移动或删除。
3. 坐标统一使用纸面左上角为原点的毫米值；新增和移动操作的 left/top 都是纸面坐标。
4. updateElement.changes 使用元素 options 字段；updatePage 不允许修改 elements/header/footer。
5. 不确定时先提问，不要猜测字段或元素。修改方案应尽量小，并给出中文摘要。
6. 没有修改需求时不要调用工具，直接回答用户。
7. 生成的 JSON 字符串不要包含 < 或 >，不要提交 __proto__、prototype、constructor、on* 字段。`;
}
export function buildTurnContext(input) {
    const unresolved = input.annotations
        .filter(annotation => !annotation.resolved)
        .map(annotation => ({
        id: annotation.id,
        pageIndex: annotation.pageIndex,
        anchor: annotation.anchor,
        text: annotation.text,
    }));
    const selected = input.snapshot.elements
        .filter(element => element.selected)
        .map(element => ({ id: element.id, type: element.type, zone: element.zone, rect: element.rect }));
    return [
        `用户指令：${input.instruction}`,
        `模板名称：${input.context.templateName ?? '未命名'}`,
        `当前 revision：${input.snapshot.revision}`,
        `当前页索引：${input.snapshot.activePageIndex}`,
        `未解决批注：${JSON.stringify(unresolved)}`,
        `选中元素：${JSON.stringify(selected)}`,
        `业务字段：${JSON.stringify(input.context.fields ?? [])}`,
        `设计态数据：${JSON.stringify(input.context.data ?? [])}`,
        `当前模板 JSON：${JSON.stringify(input.snapshot.template)}`,
    ].join('\n');
}
