import http from '@/utils/http'
import { getAuthToken } from '@/utils/auth'

const BASE = '/lb-api'
// 空闲超时：超过该时长未收到任何 SSE 数据才判定停滞（工具调用等待也可能较久，故不宜太短）
const HERMES_STREAM_IDLE_TIMEOUT_MS = 5 * 60 * 1000

const extractErrorMessage = (payload, fallback) => {
  if (!payload) return fallback
  if (typeof payload === 'string') return payload
  return payload.message || payload.error?.message || payload.error || JSON.stringify(payload)
}

// ── 会话 CRUD ─────────────────────────────────────────────

export const listSessions = () =>
  http.get(`${BASE}/api/hermes/sessions`)

export const createSession = (title) =>
  http.post(`${BASE}/api/hermes/sessions`, { title })

export const deleteSession = (id) =>
  http.delete(`${BASE}/api/hermes/sessions/${id}`)

export const getMessages = (sessionId) =>
  http.get(`${BASE}/api/hermes/sessions/${sessionId}/messages`)

// ── SSE 流式对话 ─────────────────────────────────────────

/**
 * 通过 lb-server 代理 Hermes SSE 流式对话
 * @param {Object} options
 * @param {Array}   options.messages    - 消息列表 [{role, content}]
 * @param {number|null} options.sessionId - 会话 ID（可选）
 * @param {Function} options.onMeta     - 收到 meta 事件 {sessionId}
 * @param {Function} options.onText      - 收到 text 片段（字符串）
 * @param {Function} options.onThinking  - 收到 thinking 事件（对象）
 * @param {Function} options.onDone     - 完成
 * @param {Function} options.onError    - 出错（含流被中途中断、空闲超时、HTTP/上游错误）
 * @param {Function} options.onAbort    - 用户主动停止（调用返回的 controller.abort()）
 * @returns {AbortController}
 */
export const hermesStreamChat = ({
  messages,
  sessionId = null,
  onMeta,
  onText,
  onThinking,
  onDone,
  onError,
  onAbort,
}) => {
  const controller = new AbortController()
  let timedOut = false
  let settled = false // 只回调一次结束（done / error / abort），避免重复提示
  let idleTimer = null

  const clearIdleTimer = () => {
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null }
  }
  const resetIdleTimer = () => {
    clearIdleTimer()
    idleTimer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, HERMES_STREAM_IDLE_TIMEOUT_MS)
  }
  resetIdleTimer()

  // 统一处理中断：用户主动停止时静默结束，超时才报错
  const handleFailure = (err) => {
    clearIdleTimer()
    if (settled) return
    settled = true
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      if (timedOut) {
        if (onError) onError(new Error('连接停滞超时，长时间未收到响应，请重试'))
      } else if (onAbort) {
        onAbort()
      }
      return
    }
    if (onError) onError(err)
  }

  const body = {
    messages: messages.filter((m) => m.role && String(m.content || '').trim()),
    stream: true,
  }
  if (sessionId) body.sessionId = sessionId

  fetch(`${BASE}/api/hermes/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      // 带上用户 token
      ...(getAuthToken() && { Authorization: `Bearer ${getAuthToken()}` }),
    },
    body: JSON.stringify(body),
    signal: controller.signal,
  })
    .then(async (resp) => {
      if (!resp.ok) {
        // 透传响应体里的错误信息，否则只有状态码难以定位
        let detail = ''
        try { detail = extractErrorMessage(JSON.parse(await resp.text()), '') } catch { /* 非 JSON 忽略 */ }
        throw new Error(detail ? `HTTP ${resp.status}：${detail}` : `HTTP ${resp.status}`)
      }
      if (!resp.body) throw new Error('连接已建立但未返回数据流')

      const reader = resp.body.getReader()
      const decoder = new TextDecoder('utf-8')
      let eventName = null
      let dataBuffer = ''
      let doneEmitted = false

      const read = () => {
        reader.read().then(({ done, value }) => {
          if (done) {
            clearIdleTimer()
            if (settled) return
            settled = true
            if (!doneEmitted) {
              // 流已结束却没收到 done 事件 = 上游/连接中途中断，不能当正常完成静默结束
              if (onError) onError(new Error('连接中断，回复未完整生成，请重试'))
            } else if (onDone) {
              onDone()
            }
            return
          }
          resetIdleTimer()

          const chunk = decoder.decode(value, { stream: true })
          const parts = (dataBuffer + chunk).split('\n')
          dataBuffer = parts.pop() || ''

          for (let i = 0; i < parts.length; i++) {
            const line = parts[i].replace(/\r$/, '')

            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim()
              continue
            }

            if (line.startsWith('data:')) {
              // 可能多行 data
              let dataVal = line.slice(5)
              // 如果下一行不是 event: 或 data: 且不是空行，继续拼接
              while (i + 1 < parts.length && !parts[i + 1].startsWith('event:') && !parts[i + 1].startsWith('data:') && parts[i + 1] !== '') {
                i++
                dataVal += '\n' + parts[i]
              }
              dataVal = dataVal.trim()

              // done 事件可能只有空 data，此时也需要结束
              if (eventName === 'done') {
                if (!doneEmitted && !settled) {
                  settled = true
                  if (onDone) onDone()
                }
                doneEmitted = true
                eventName = null
                continue
              }

              if (!dataVal || dataVal === '[DONE]') continue

              try {
                const payload = JSON.parse(dataVal)

                if (eventName === 'meta' && onMeta) {
                  console.debug('[SSE] meta event received:', payload)
                  onMeta(payload)
                } else if (eventName === 'text' && onText) {
                  console.debug('[SSE] text event received:', payload)
                  onText(typeof payload === 'string' ? payload : JSON.stringify(payload))
                } else if (eventName === 'thinking' && onThinking) {
                  console.debug('[SSE] thinking event received:', payload)
                  onThinking(payload)
                } else if (eventName === 'done') {
                  console.debug('[SSE] done event received')
                  if (!doneEmitted && !settled) {
                    settled = true
                    if (onDone) onDone()
                  }
                  doneEmitted = true
                } else if (eventName === 'error') {
                  console.error('[SSE] error event received:', payload)
                  if (!settled) {
                    settled = true
                    clearIdleTimer()
                    if (onError) onError(new Error(extractErrorMessage(payload, '上游返回错误')))
                  }
                }
              } catch (e) {
                // JSON 解析失败，当作纯文本处理
                if (eventName === 'text' && onText) onText(dataVal)
              }
              eventName = null
              continue
            }

            if (line === '') {
              // 空行 = 事件结束
              eventName = null
            }
          }

          read()
        }).catch(handleFailure)
      }

      read()
    })
    .catch(handleFailure)

  return controller
}
