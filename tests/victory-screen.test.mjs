import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('victory result displays the population without unnecessary decimal places', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { default: VictoryScreen } = await server.ssrLoadModule('/src/VictoryScreen.tsx')
    const html = renderToStaticMarkup(createElement(VictoryScreen, { time: 0, onRestart() {} }))
    assert.match(html, /現地生物 10億 体をすべて排除した。/)
  } finally {
    await server.close()
  }
})
