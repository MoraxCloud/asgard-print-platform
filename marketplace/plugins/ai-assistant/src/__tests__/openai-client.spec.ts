import { describe, expect, it, vi } from 'vitest'
import { streamChatCompletion } from '../openai-client'
import type { ChatMessage, ChatTool } from '../openai-client'

function sse(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\r\n\r\n`
}

function responseFromText(text: string, status = 200): Response {
  const bytes = new TextEncoder().encode(text)
  return new Response(new ReadableStream({
    start(controller) {
      for (let offset = 0; offset < bytes.length; offset += 7) {
        controller.enqueue(bytes.slice(offset, offset + 7))
      }
      controller.close()
    },
  }), { status, headers: { 'content-type': 'text/event-stream' } })
}

const messages: ChatMessage[] = [{ role: 'user', content: '把标题改成蓝色' }]
const tools: ChatTool[] = [{
  type: 'function',
  function: {
    name: 'propose_template_changes',
    description: '提交模板修改方案',
    parameters: { type: 'object', properties: {} },
  },
}]

describe('OpenAI 流式客户端', () => {
  it('解析跨块文本与 tool call 参数', async () => {
    const events = [
      sse({ choices: [{ delta: { content: '开始调整' } }] }),
      sse({ choices: [{ delta: { tool_calls: [{
        index: 0,
        id: 'call_1',
        type: 'function',
        function: { name: 'propose_template_changes', arguments: '{"summary":' },
      }] } }] }),
      sse({ choices: [{ delta: { tool_calls: [{
        index: 0,
        function: { arguments: '"改标题","operations":[]}' },
      }] } }] }),
      'data: [DONE]\r\n\r\n',
    ]
    const fetchMock = vi.fn(async () => responseFromText(events.join('')))
    const onDelta = vi.fn()

    const result = await streamChatCompletion({
      baseUrl: 'http://proxy.test/v1',
      model: 'demo-model',
      messages,
      tools,
      fetch: fetchMock,
    }, onDelta)

    expect(onDelta.mock.calls.map(call => call[0])).toEqual(['开始调整'])
    expect(result).toEqual({
      content: '开始调整',
      toolCalls: [{
        id: 'call_1',
        name: 'propose_template_changes',
        arguments: '{"summary":"改标题","operations":[]}',
      }],
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://proxy.test/v1/chat/completions')
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: 'demo-model',
      messages,
      tools,
      stream: true,
    })
  })

  it('没有 [DONE] 或 finish_reason 的截断流视为失败', async () => {
    const fetchMock = vi.fn(async () => responseFromText(
      sse({ choices: [{ delta: { content: '半截内容' } }] }),
    ))

    await expect(streamChatCompletion({
      baseUrl: 'http://proxy.test/v1',
      model: 'demo-model',
      messages,
      tools,
      fetch: fetchMock,
    }, vi.fn())).rejects.toThrow(/意外结束|截断/)
  })

  it('finish_reason 可以作为流正常结束标记', async () => {
    const fetchMock = vi.fn(async () => responseFromText(
      sse({ choices: [{ delta: { content: '完整内容' }, finish_reason: 'stop' }] }),
    ))

    await expect(streamChatCompletion({
      baseUrl: 'http://proxy.test/v1',
      model: 'demo-model',
      messages,
      tools,
      fetch: fetchMock,
    }, vi.fn())).resolves.toMatchObject({ content: '完整内容', toolCalls: [] })
  })

  it('上游 HTTP 错误保留状态码和消息', async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ error: { message: 'rate limited' } }),
      { status: 429, headers: { 'content-type': 'application/json' } },
    ))

    await expect(streamChatCompletion({
      baseUrl: 'http://proxy.test/v1',
      model: 'demo-model',
      messages,
      tools,
      fetch: fetchMock,
    }, vi.fn())).rejects.toMatchObject({ status: 429, message: 'rate limited' })
  })
})
