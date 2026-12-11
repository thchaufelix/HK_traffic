import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const API_ROUTES: Record<string, string> = {
  '/api/traffic-speed': '/functions/api/traffic-speed.ts',
  '/api/traffic-news': '/functions/api/traffic-news.ts',
  '/api/tdas-route': '/functions/api/tdas-route.ts',
}

interface WebHeaders {
  set(name: string, value: string): void
  append(name: string, value: string): void
  forEach(callback: (value: string, key: string) => void): void
}

interface WebResponse {
  status: number
  headers: WebHeaders
  text(): Promise<string>
}

interface WebRequestInit {
  method?: string
  headers?: WebHeaders
  body?: string
}

interface IncomingReq extends AsyncIterable<unknown> {
  url?: string
  method?: string
  headers?: Record<string, string | string[] | undefined>
}

interface WebGlobals {
  Headers: new () => WebHeaders
  Request: new (input: string, init?: WebRequestInit) => unknown
  Response: new (body?: string | null, init?: { status?: number }) => WebResponse
  TextEncoder: new () => { encode(input: string): Uint8Array }
  TextDecoder: new () => { decode(input: Uint8Array): string }
}

type PagesHandler = (context: {
  request: unknown
  functionPath: string
  waitUntil: (promise: Promise<unknown>) => void
  passThroughOnException: () => void
  next: (input?: unknown, init?: unknown) => Promise<WebResponse>
  env: Record<string, unknown>
  params: Record<string, string>
  data: Record<string, unknown>
}) => WebResponse | Promise<WebResponse>

async function readBodyText(req: AsyncIterable<unknown>, globals: WebGlobals): Promise<string> {
  const chunks: Uint8Array[] = []
  const encoder = new globals.TextEncoder()
  for await (const chunk of req) {
    if (chunk instanceof Uint8Array) {
      chunks.push(chunk)
    } else if (typeof chunk === 'string') {
      chunks.push(encoder.encode(chunk))
    }
  }
  const totalLength = chunks.reduce((sum, item) => sum + item.byteLength, 0)
  const merged = new Uint8Array(totalLength)
  let offset = 0
  for (const item of chunks) {
    merged.set(item, offset)
    offset += item.byteLength
  }
  return new globals.TextDecoder().decode(merged)
}

function cloudflarePagesApiDevPlugin(): Plugin {
  return {
    name: 'cloudflare-pages-api-dev',
    configureServer(server) {
      server.middlewares.use(async (rawReq, res, next) => {
        const req = rawReq as unknown as IncomingReq
        const rawUrl = req.url ?? ''
        const pathname = rawUrl.split('?')[0] ?? ''
        const modulePath = API_ROUTES[pathname]
        if (!modulePath) {
          next()
          return
        }

        try {
          const globals = globalThis as unknown as WebGlobals
          const mod = (await server.ssrLoadModule(modulePath)) as Record<
            string,
            PagesHandler | undefined
          >
          const method = (req.method ?? 'GET').toUpperCase()
          const handler =
            method === 'GET'
              ? (mod.onRequestGet ?? mod.onRequest)
              : method === 'POST'
                ? (mod.onRequestPost ?? mod.onRequest)
                : method === 'OPTIONS'
                  ? (mod.onRequestOptions ?? mod.onRequest)
                  : mod.onRequest

          if (!handler) {
            res.statusCode = 405
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(JSON.stringify({ error: `Method ${method} not allowed` }))
            return
          }

          const headers = new globals.Headers()
          for (const [key, value] of Object.entries(req.headers ?? {})) {
            if (typeof value === 'string') {
              headers.set(key, value)
            } else if (Array.isArray(value)) {
              for (const entry of value) {
                headers.append(key, entry)
              }
            }
          }

          const hasBody = method === 'POST' || method === 'PUT' || method === 'PATCH'
          const body = hasBody ? await readBodyText(req, globals) : undefined
          const request = new globals.Request(`http://localhost:5173${rawUrl || pathname}`, {
            method,
            headers,
            body: hasBody ? body : undefined,
          })

          const response = await handler({
            request,
            functionPath: pathname,
            waitUntil: () => {},
            passThroughOnException: () => {},
            next: async () => new globals.Response(null, { status: 404 }),
            env: {},
            params: {},
            data: {},
          })

          res.statusCode = response.status
          response.headers.forEach((value, key) => {
            res.setHeader(key, value)
          })
          if (response.status === 204) {
            res.end()
          } else {
            res.end(await response.text())
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Local API middleware error'
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify({ error: message }))
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), cloudflarePagesApiDevPlugin()],
  server: {
    port: 5173,
    strictPort: true,
  },
})
