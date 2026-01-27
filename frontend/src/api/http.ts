// 统一的 HTTP 请求封装：在请求头中自动携带 apikey，并提供超时与错误信息。
export type HttpError = {
  status: number
  statusText: string
  url: string
  bodyText?: string
}

export async function httpRequest<T>(
  url: string,
  options: RequestInit & { apiKey?: string; timeoutMs?: number } = {},
): Promise<T> {
  const { apiKey, timeoutMs = 30000, headers, ...rest } = options

  const controller = new AbortController()
  const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const mergedHeaders = new Headers(headers ?? {})

    if (apiKey && apiKey.length > 0) {
      // Nginx 侧要求所有 /api/* 请求必须携带 apikey 头部，否则返回 401。
      mergedHeaders.set('apikey', apiKey)
    }

    const resp = await fetch(url, {
      ...rest,
      headers: mergedHeaders,
      signal: controller.signal,
    })

    if (!resp.ok) {
      const bodyText = await safeReadText(resp)
      const err: HttpError = {
        status: resp.status,
        statusText: resp.statusText,
        url,
        bodyText,
      }
      throw err
    }

    return (await resp.json()) as T
  } finally {
    clearTimeout(timeoutHandle)
  }
}

async function safeReadText(resp: Response): Promise<string | undefined> {
  try {
    return await resp.text()
  } catch {
    return undefined
  }
}
