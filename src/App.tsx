import { useEffect, useReducer, useRef, useState } from 'react'
import { bananaCost, INITIAL_POPULATION, isLeveledUpgrade, MAX_BANANAS, MAX_UPGRADE_LEVEL, nativeSpawnBatchSize, nativeSpawnInterval, nativeSpawnLimit, upgradeCost, UPGRADES, UPGRADE_ORDER } from './game/data'
import { canPurchaseBanana, canPurchaseUpgrade, clearSave, getUpgradeLevel, getWideAreaRate, hasAvailableUpgrade, initialState, loadState, reducer, saveState, type Action, type GameState } from './game/engine'
import { fmt, fmtTime } from './game/format'
import PlanetScene, { type CameraMode } from './PlanetScene'
import VictoryScreen from './VictoryScreen'
import './App.css'

type Dispatch = (action: Action) => void

const showDebug = import.meta.env.VITE_SHOW_DEBUG === undefined
  ? import.meta.env.DEV
  : import.meta.env.VITE_SHOW_DEBUG === 'true'

function StoryContent() {
  return <>
    <p>あなたは、この惑星に暮らす現地生物の殲滅を命じられたエージェント。しかし、着陸に失敗し、宇宙船は大破。頼みの強力な武器も使えなくなってしまいました。</p>
    <p>それでも、あなたはへこたれません。はじめは己の身ひとつ。現地生物から得たバイオマスを力に変え、装備を整え、任務を遂行しましょう！</p>
  </>
}

function Header({ s, dispatch, shipReady, purchaseAvailable, hologramOpen, onOpenHologram }: {
  s: GameState
  dispatch: Dispatch
  shipReady: boolean
  purchaseAvailable: boolean
  hologramOpen: boolean
  onOpenHologram: () => void
}) {
  const pct = (1 - s.population / INITIAL_POPULATION) * 100
  return (
    <header className="header">
      <div className="pop">
        <div className="pop-label">現地生物 残り</div>
        <div className="pop-value">{s.population.toLocaleString('ja-JP')} <small>体</small></div>
        <div className="bar"><div className="bar-fill" style={{ width: `${pct}%` }} /></div>
        <div className="small-text muted">広域殲滅 {fmt(s.wonAt === null ? getWideAreaRate(s) : 0, 1)} 体/秒</div>
      </div>
      <div className="header-side">
        <div className="bio-info">
          <div className="bio-label">バイオマス</div>
          <div className="bio"><span aria-hidden="true">🧬</span> {fmt(s.biomass)}</div>
        </div>
        {!hologramOpen && (
          <div className="header-upgrade-wrap">
            <button className="header-upgrade" type="button" aria-label={shipReady && purchaseAvailable ? '強化メニューを開く（購入可能）' : '強化メニューを開く'} title={shipReady ? (purchaseAvailable ? '購入可能！' : '強化メニューを開く') : '宇宙船を利用できません'} disabled={!shipReady} onClick={onOpenHologram}>
              強化
              {shipReady && purchaseAvailable && <span className="upgrade-badge" aria-hidden="true">!</span>}
            </button>
            <button className="header-upgrade auto-pursuit-toggle" type="button" aria-label="自動追跡" aria-pressed={!!s.upgrades.autoAttack && s.autoAttackEnabled} title={s.upgrades.autoAttack ? '自動追跡を切り替える' : '自動追跡の解放後に使用できます'} disabled={!s.upgrades.autoAttack} onClick={() => dispatch({ type: 'setAutoAttack', enabled: !s.autoAttackEnabled })}>
              自動追跡 {s.upgrades.autoAttack && s.autoAttackEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        )}
      </div>
    </header>
  )
}

export function UpgradeWindow({ s, dispatch, onClose, onReset, onPreviewVictory }: { s: GameState; dispatch: Dispatch; onClose: () => void; onReset: () => void; onPreviewVictory: () => void }) {
  const [tab, setTab] = useState<'upgrades' | 'items' | 'help'>('upgrades')
  const upgradeAvailable = hasAvailableUpgrade(s)
  const itemAvailable = canPurchaseBanana(s)
  return (
    <aside className="upgrade-window hologram-window" aria-label="強化ウィンドウ">
      <div className="window-heading">
        <div><span className="eyebrow">SHIP SYSTEM / HOLOGRAM</span><h2>強化メニュー</h2></div>
        <button className="window-toggle" aria-label="強化ウィンドウを閉じる" onClick={onClose}>×</button>
      </div>
      <nav className="tabs" aria-label="強化メニュー">
        <button className={tab === 'upgrades' ? 'tab selected' : 'tab'} aria-label={upgradeAvailable ? '強化（購入可能）' : '強化'} onClick={() => setTab('upgrades')}>強化{upgradeAvailable && <span className="tab-badge" aria-hidden="true">!</span>}</button>
        <button className={tab === 'items' ? 'tab selected' : 'tab'} aria-label={itemAvailable ? 'アイテム（購入可能）' : 'アイテム'} onClick={() => setTab('items')}>アイテム{itemAvailable && <span className="tab-badge" aria-hidden="true">!</span>}</button>
        <button className={tab === 'help' ? 'tab selected' : 'tab'} onClick={() => setTab('help')}>案内</button>
      </nav>
      <div className="window-content">
        {tab === 'upgrades' ? (
          <section className="panel">
            <h2>🧬 バイオマス強化</h2>
            {showDebug && <label className="debug-toggle">
              <input type="checkbox" checked={s.debugMode} onChange={(event) => dispatch({ type: 'setDebugMode', enabled: event.target.checked })} />
              デバッグモード（順序制限なし・購入無料）
            </label>}
            {showDebug && s.debugMode && <>
              <p className="small-text muted">再読み込みでオフになります。解放した強化は保存されます。</p>
              <button type="button" className="small" onClick={onPreviewVictory}>クリア画面を確認</button>
            </>}
            {UPGRADE_ORDER.map((id, index) => {
              const upgrade = UPGRADES[id]
              const unlocked = !!s.upgrades[id]
              const level = isLeveledUpgrade(id) ? getUpgradeLevel(s, id) : Number(unlocked)
              const maxed = isLeveledUpgrade(id) ? level >= MAX_UPGRADE_LEVEL : unlocked
              const available = level > 0 || s.debugMode || index === 0 || !!s.upgrades[UPGRADE_ORDER[index - 1]]
              if (!available) return null
              return (
                <div key={id} className="research-item">
                  <button className="research" disabled={!canPurchaseUpgrade(s, id)} onClick={() => dispatch({ type: 'upgrade', id })}>
                    <span className="research-head"><strong>{upgrade.name}{isLeveledUpgrade(id) && level > 0 ? ` Lv${level}` : ''}</strong><span>{maxed ? (isLeveledUpgrade(id) ? '最大' : '解放済み') : s.debugMode ? '無料' : `🧬${fmt(upgradeCost(id, level))}`}</span></span>
                  </button>
                  <div className="research-details">{upgrade.description}</div>
                </div>
              )
            })}
          </section>
        ) : tab === 'items' ? (
          <section className="panel">
            <h2>アイテム</h2>
            <div className="research-item">
              <button className="research" disabled={!itemAvailable} onClick={() => dispatch({ type: 'buyBanana' })}>
                <span className="research-head"><strong>🍌 バナナ</strong><span>{s.bananas >= MAX_BANANAS ? '購入上限' : s.debugMode ? '無料' : `🧬${fmt(bananaCost(s.bananas))}`}</span></span>
              </button>
              <div className="item-details">
                <div>所持 {s.bananas} / {MAX_BANANAS} ・出現上限 {nativeSpawnLimit(s.bananas)}体 ・{nativeSpawnInterval(s.bananas).toFixed(2)}秒ごとに最大{nativeSpawnBatchSize(s.bananas)}体出現</div>
                <div>購入ごとに出現上限と一度の出現数が増え、出現間隔が19%短くなります。</div>
              </div>
            </div>
          </section>
        ) : (
          <section className="panel guide">
            <h2>ストーリー</h2>
            <StoryContent />
            <h2>遊び方</h2>
            <p>現地生物をクリックするかHキーで追跡します。通常種は素手で3回、ナイフで1回の攻撃で倒せます。</p>
            <p>バイオマスで強化を順に購入します。次の強化は前の強化を解放すると表示されます。新しい武器は自動装備され、能力は自動で有効になります。</p>
            <p>自動追跡を解放すると、画面上部のボタンでON/OFFできます。手動追跡やAK5の自動発砲は停止しません。</p>
            <p>ドローン、クローン、衛星兵器と感染は、画面外でも広域殲滅を行います。殲滅速度は解放やレベルアップで増えます。</p>
            <p>アイテムのバナナを購入すると、現地生物の出現が速くなり、同時出現数も増えます。効果は永続します。</p>
            <p>宇宙船、バイオマスの横の強化ボタン、またはUキーで強化メニューを開きます。地面のセルをクリックすると移動します。</p>
            <p>カメラは追従・自由・FPSから選べ、初期設定は追従です。FPSではドラッグで見回せます。照準ボタンで視点を戻せます。</p>
            <p className="muted">経過 {fmtTime(s.time)} ・ 自動保存</p>
            <button className="danger small" onClick={() => {
              if (confirm('セーブデータを消して最初からやり直しますか？')) {
                onReset()
              }
            }}>リセット</button>
          </section>
        )}
      </div>
    </aside>
  )
}

export default function App() {
  const [s, dispatch] = useReducer(reducer, undefined, loadState)
  const [hologramOpen, setHologramOpen] = useState(false)
  const [shipReady, setShipReady] = useState(false)
  const [centerCameraRequest, setCenterCameraRequest] = useState(0)
  const [cameraMode, setCameraMode] = useState<CameraMode>('follow')
  const [victoryPreviewTime, setVictoryPreviewTime] = useState<number | null>(null)
  const [gameKey, setGameKey] = useState(0)
  const [dps, setDps] = useState(0)
  const upgradeAvailable = hasAvailableUpgrade(s)
  const victoryTime = victoryPreviewTime ?? s.wonAt
  const stateRef = useRef(s)
  useEffect(() => { stateRef.current = s }, [s])
  useEffect(() => {
    let last = performance.now()
    const timer = setInterval(() => {
      const now = performance.now()
      const dt = (now - last) / 1000
      last = now
      if (s.storySeen && dt > 0) dispatch({ type: 'tick', dt })
    }, 100)
    const save = setInterval(() => saveState(stateRef.current), 5000)
    const onUnload = () => saveState(stateRef.current)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      clearInterval(timer)
      clearInterval(save)
      window.removeEventListener('beforeunload', onUnload)
    }
  }, [s.storySeen])

  function startGame() {
    const started = reducer(stateRef.current, { type: 'startGame' })
    stateRef.current = started
    saveState(started)
    dispatch({ type: 'startGame' })
  }

  function resetGame() {
    clearSave()
    stateRef.current = initialState()
    dispatch({ type: 'reset' })
    setGameKey((key) => key + 1)
    setShipReady(false)
    setHologramOpen(false)
    setVictoryPreviewTime(null)
    setDps(0)
  }

  return (
    <div className="app" onContextMenu={(event) => event.preventDefault()}>
      {!s.storySeen ? (
        <div className="story-overlay" role="dialog" aria-modal="true" aria-labelledby="story-title">
          <div className="story-card">
            <span className="eyebrow">MISSION BRIEFING</span>
            <h1 id="story-title">ストーリー</h1>
            <StoryContent />
            <button type="button" className="story-start" onClick={startGame} autoFocus>ゲーム開始</button>
          </div>
        </div>
      ) : <>
      <Header s={s} dispatch={dispatch} shipReady={shipReady} purchaseAvailable={upgradeAvailable || canPurchaseBanana(s)} hologramOpen={hologramOpen} onOpenHologram={() => setHologramOpen(true)} />
      <main className="dashboard">
        <div className="stage-column">
          {s.debugMode && <div className="debug-dps" aria-label="直近10秒のDPS">DPS <strong>{dps.toFixed(1)}</strong><span>（直近10秒）</span></div>}
          <section className="planet-panel" aria-label="惑星の3Dイメージ">
            <PlanetScene
              key={gameKey}
              state={s}
              upgradeAvailable={upgradeAvailable}
              hologramOpen={hologramOpen}
              centerCameraRequest={centerCameraRequest}
              cameraMode={cameraMode}
              onMove={(dx, dz) => dispatch({ type: 'movePlayer', dx, dz })}
              onDefeat={(source, kind) => dispatch({ type: 'defeat', source, kind })}
              onDpsChange={setDps}
              onOpenHologram={() => setHologramOpen(true)}
              onCloseHologram={() => setHologramOpen(false)}
              onShipReady={setShipReady}
            >
              {hologramOpen && <UpgradeWindow s={s} dispatch={dispatch} onClose={() => setHologramOpen(false)} onPreviewVictory={() => {
                setVictoryPreviewTime(s.time)
                setHologramOpen(false)
              }} onReset={resetGame} />}
            </PlanetScene>
          </section>
          {!hologramOpen && (
            <div className="scene-actions" aria-label="カメラ操作">
              <select aria-label="カメラモード" value={cameraMode} onChange={(event) => {
                const mode = event.target.value
                if (mode === 'free' || mode === 'follow' || mode === 'fps') setCameraMode(mode)
              }}>
                <option value="follow">追従</option>
                <option value="free">自由</option>
                <option value="fps">FPS</option>
              </select>
              <button type="button" aria-label="カメラをプレイヤーに戻す" title="カメラをプレイヤーに戻す" onClick={() => setCenterCameraRequest((count) => count + 1)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="1.4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                </svg>
              </button>
            </div>
          )}
        </div>
      </main>
      {victoryTime !== null && <VictoryScreen time={victoryTime} onClose={victoryPreviewTime !== null ? () => setVictoryPreviewTime(null) : undefined} onRestart={resetGame} />}
      </>}
    </div>
  )
}
