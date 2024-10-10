import { fileURLToPath, URL } from 'node:url'
import type { IncomingMessage, ServerResponse } from 'node:http'

import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import vueDevTools from 'vite-plugin-vue-devtools'

const publicEnv = ['VITE_GIGYA_API_KEY', 'VITE_GIGYA_DOMAIN'] as const
const serverEnv = ['GIGYA_APP_KEY', 'GIGYA_APP_SECRET'] as const

function readBody(req: IncomingMessage) {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function gigyaTokenBackend(env: Record<string, string>): Plugin {
  const handle: Connect.NextHandleFunction = (req, res, next) => {
    const path = (req.url || '').split('?')[0]
    if (!path.endsWith('/api/accounts-token')) {
      next()
      return
    }
    void serveToken(req, res, env)
  }

  return {
    name: 'gigya-user-secret-backend',
    configureServer(server) {
      server.middlewares.use(handle)
    },
    configurePreviewServer(server) {
      server.middlewares.use(handle)
    },
    transformIndexHtml(html) {
      return publicEnv.reduce(
        (result, key) => result.replaceAll(`%${key}%`, env[key] ?? ''),
        html,
      )
    },
  }
}

async function serveToken(req: IncomingMessage, res: ServerResponse, env: Record<string, string>) {
  if (req.method !== 'POST') {
    res.statusCode = 405
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ errorCode: 405, errorMessage: 'POST required' }))
    return
  }

  let uid = ''
  try {
    const parsed = JSON.parse(await readBody(req)) as { uid?: unknown }
    uid = typeof parsed.uid === 'string' ? parsed.uid : ''
  } catch {
    uid = ''
  }
  if (!/^[A-Za-z0-9._-]{1,128}$/.test(uid)) {
    res.statusCode = 400
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ errorCode: 400, errorMessage: 'uid required' }))
    return
  }

  const missing = [...publicEnv, ...serverEnv].filter((key) => !env[key])
  if (missing.length > 0) {
    res.statusCode = 500
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ errorCode: 500, errorMessage: 'server is missing Gigya configuration' }))
    return
  }

  const gigya = await fetch(`https://accounts.${env.VITE_GIGYA_DOMAIN}/accounts.token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      uid,
      method: 'otp',
      channel: 'email',
      resource: 'urn:gigya:confirm_communication',
      apiKey: env.VITE_GIGYA_API_KEY,
      userKey: env.GIGYA_APP_KEY,
      secret: env.GIGYA_APP_SECRET,
      response_type: 'token',
      httpStatusCodes: 'true',
    }),
  })
  res.statusCode = gigya.status
  res.setHeader('content-type', gigya.headers.get('content-type') || 'application/json')
  res.end(await gigya.text())
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), '')
  return {
    base: '/external-doi/',
    envPrefix: ['VITE_'],
    plugins: [
      gigyaTokenBackend(env),
      vue(),
      vueJsx(),
      vueDevTools(),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
  }
})
