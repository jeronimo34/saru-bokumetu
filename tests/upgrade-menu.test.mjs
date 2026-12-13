import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('upgrade menu shows only unlocked and prerequisite-ready upgrades', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { initialState } = await server.ssrLoadModule('/src/game/engine.ts')
    const { UpgradeWindow } = await server.ssrLoadModule('/src/App.tsx')
    const state = initialState()
    const render = () => renderToStaticMarkup(createElement(UpgradeWindow, {
      s: state, dispatch() {}, onClose() {}, onReset() {}, onPreviewVictory() {},
    }))

    let html = render()
    assert.match(html, /<strong>ナイフ<\/strong>/)
    assert.doesNotMatch(html, /<strong>AK5<\/strong>/)

    state.upgrades.knife = true
    html = render()
    assert.match(html, /<button class="research" disabled=""><span class="research-head"><strong>AK5<\/strong>/)
    assert.doesNotMatch(html, /<strong>自動追跡<\/strong>/)
    assert.doesNotMatch(html, /前の強化が必要/)

    state.upgrades.satellite = true
    html = render()
    assert.match(html, /<strong>衛星兵器 Lv1<\/strong>/)
    assert.match(html, /<strong>感染<\/strong>/)
    assert.doesNotMatch(html, /<strong>自爆ドローン<\/strong>/)

    state.debugMode = true
    html = render()
    assert.match(html, /<strong>自動追跡<\/strong>/)
    assert.match(html, /<strong>自爆ドローン<\/strong>/)
  } finally {
    await server.close()
  }
})

test('debug controls follow the build option and development default', async () => {
  for (const [dev, option, visible] of [
    [true, undefined, true],
    [false, undefined, false],
    [true, 'false', false],
    [false, 'true', true],
  ]) {
    const server = await createServer({
      configFile: false,
      define: {
        'import.meta.env.DEV': JSON.stringify(dev),
        'import.meta.env.VITE_SHOW_DEBUG': option === undefined ? 'undefined' : JSON.stringify(option),
      },
      optimizeDeps: { noDiscovery: true },
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'custom',
    })
    try {
      const { initialState } = await server.ssrLoadModule('/src/game/engine.ts')
      const { UpgradeWindow } = await server.ssrLoadModule('/src/App.tsx')
      const state = initialState()
      state.debugMode = true
      const html = renderToStaticMarkup(createElement(UpgradeWindow, {
        s: state, dispatch() {}, onClose() {}, onReset() {}, onPreviewVictory() {},
      }))
      assert.equal(html.includes('デバッグモード'), visible, `dev=${dev}, option=${option}`)
      assert.equal(html.includes('クリア画面を確認'), visible, `dev=${dev}, option=${option}`)
    } finally {
      await server.close()
    }
  }
})
