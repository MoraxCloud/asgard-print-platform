export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  tool_call_id?: string
  name?: string
}

export interface ChatTool {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

export interface ToolCall {
  id: string
  name: string
  arguments: string
}

export interface StreamChatOptions {
  baseUrl: string
  model: string
  messages: ChatMessage[]
  tools: ChatTool[]
  signal?: AbortSignal
  headers?: Record<string, string>
  fetch?: typeof fetch
}

export interface StreamChatResult {
  content: string
  toolCalls: ToolCall[]
}

export class OpenAIRequestError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'OpenAIRequestError'
    this.status = status
  }
}

interface DeltaToolCall {
  index?: number
  id?: string
  type?: string
  function?: { name?: string; arguments?: string }
}

interface ChatChunk {
  choices?: Array<{
    delta?: { content?: string; tool_calls?: DeltaToolCall[] }
    finish_reason?: string | null
  }>
}

export async function streamChatCompletion(
  options: StreamChatOptions,
  onDelta: (delta: string) => void,
): Promise<StreamChatResult> {
  const endpoint = options.baseUrl.endsWith('/chat/completions')
    ? options.baseUrl
    : `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`
  const doFetch = options.fetch ?? fetch
  const response = await doFetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...options.headers },
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
      tools: options.tools,
      tool_choice: 'auto',
      stream: true,
    }),
    signal: options.signal,
  })

  if (!response.ok) {
    const text = await response.text()
    let message = `模型请求失败（${response.status}）`
    try {
      const payload = JSON.parse(text) as { error?: { message?: string } }
      if (payload.error?.message) message = payload.error.message
    } catch {
      if (text) message = text
    }
    throw new OpenAIRequestError(message, response.status)
  }
  if (!response.body) throw new Error('模型响应没有可读流')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const calls = new Map<number, ToolCall>()
  let content = ''
  let buffer = ''
  let dataLines: string[] = []
  let doneReceived = false
  let sawFinish = false

  const result = (): StreamChatResult => {
    const toolCalls = [...calls.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, call]) => call)
    if (toolCalls.some(call => !call.id || !call.name)) throw new Error('模型 tool call 信息不完整')
    return { content, toolCalls }
  }

  const consume = (data: string) => {
    if (!data) return false
    if (data === '[DONE]') {
      doneReceived = true
      return true
    }
    const chunk = JSON.parse(data) as ChatChunk
    const choice = chunk.choices?.[0]
    if (choice?.finish_reason) sawFinish = true
    const delta = choice?.delta
    if (delta?.content) {
      content += delta.content
      onDelta(delta.content)
    }
    for (const call of delta?.tool_calls ?? []) {
      const index = call.index ?? 0
      const current = calls.get(index) ?? { id: '', name: '', arguments: '' }
      if (call.id) current.id = call.id
      if (call.function?.name) current.name = call.function.name
      if (call.function?.arguments) current.arguments += call.function.arguments
      calls.set(index, current)
    }
    return false
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let newline = buffer.indexOf('\n')
      while (newline >= 0) {
        let line = buffer.slice(0, newline)
        buffer = buffer.slice(newline + 1)
        if (line.endsWith('\r')) line = line.slice(0, -1)
        if (line === '') {
          if (dataLines.length) {
            const receivedDone = consume(dataLines.join('\n'))
            dataLines = []
            if (receivedDone) return result()
          }
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).replace(/^ /, ''))
        }
        newline = buffer.indexOf('\n')
      }
    }

    buffer += decoder.decode()
    if (buffer.startsWith('data:')) dataLines.push(buffer.slice(5).replace(/^ /, ''))
    if (dataLines.length) consume(dataLines.join('\n'))
    if (!doneReceived && !sawFinish) throw new Error('模型流意外结束或响应被截断')
    return result()
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
