import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from 'genlayer-js'
import { studionet } from 'genlayer-js/chains'

const CONTRACT = '0xC36C71F726D45a9edd08B45aE1174f2b7D07c8a9' as const // v3 casual+public+direct; v2 archive 0xF19aCfB5B11E4f8d370d0aff58C42a45743F2486, v1 0xC8eFc9b29438CE4574136447d5366CFd109435a2
const ZERO = '0x0000000000000000000000000000000000000000'
const EXPLORER = 'https://explorer-studio.genlayer.com'
const CHAIN_HEX = '0xf22f' // 61999 (was 0xf23f=62015 — wrong chain, wallet silently rejected txs)
const STUDIO_FAUCET = 'https://studio.genlayer.com' // StudioNet faucet is built-in: 💧 button in the Studio account selector (docs.genlayer.com/developers/networks)
const RPC = 'https://studio.genlayer.com/api'
// Reown (WalletConnect) project ID — same public frontend identifier as
// Bandit Tavern Launchpad / GM Ritual. Public by design, ships in bundle.
// NOTE: cloud.reown.com allowed domains should include tavern-judge.vercel.app.
const WC_PROJECT_ID = '5194488ab401df6dd9c95f1e360d29b4'

type CaseT = {
  case_id: number; party_a: string; party_b: string; title: string
  claim_a: string; evidence_a: string; claim_b: string; evidence_b: string
  stake: string; created_at: number; deadline: number; status: string
  verdict: string; confidence: number; reasoning: string; payout_status: string; is_public?: boolean; is_casual?: boolean
}

const readClient: any = createClient({ chain: studionet as any })
const short = (a?: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '—')
const fmtGen = (wei: string | bigint) => {
  const v = BigInt(wei || '0'); const whole = v / 10n ** 18n; const frac = (v % 10n ** 18n).toString().padStart(18, '0').replace(/0+$/, '')
  return frac ? `${whole}.${frac.slice(0, 6)}` : `${whole}`
}
const parseGen = (s: string): bigint => {
  const [w, f = ''] = s.trim().split('.'); if (!/^\d+$/.test(w) || (f && !/^\d+$/.test(f))) throw new Error('Enter a valid GEN amount')
  return BigInt(w) * 10n ** 18n + BigInt((f + '000000000000000000').slice(0, 18) || '0')
}
const timeLeft = (deadline: number) => {
  const s = deadline - Math.floor(Date.now() / 1000)
  if (s <= 0) return 'deadline passed'
  if (s < 3600) return `${Math.ceil(s / 60)}m left`
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m left`
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h left`
}
const normCase = (r: any): CaseT => ({ ...r, case_id: Number(r.case_id), created_at: Number(r.created_at), deadline: Number(r.deadline), confidence: Number(r.confidence), stake: String(r.stake) })
const copyText = async (text: string) => { try { await navigator.clipboard.writeText(text); return true } catch { return false } }
const statusLabel: Record<string, string> = { OPEN: '⏳ Awaiting opponent', READY: '⚖️ Ready to settle', SETTLED: '🎓 Settled', REFUNDED: '↩️ Refunded', EXPIRED: '🍂 Expired (casual)' }
const isZero = (a?: string) => !a || a.toLowerCase() === ZERO
const isPublicOpen = (c: CaseT) => c.status === 'OPEN' && isZero(c.party_b)

export default function App() {
  const [cases, setCases] = useState<CaseT[]>(() => { try { return JSON.parse(localStorage.getItem('tavern-judge:cases-v3') || '[]') } catch { return [] } })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [account, setAccount] = useState<string>('')
  const [tab, setTab] = useState<'cases' | 'open' | 'how'>('cases')
  const [selected, setSelected] = useState<number | null>(null)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string; hash?: string } | null>(null)
  const [balance, setBalance] = useState<bigint | null>(null)
  const [claiming, setClaiming] = useState(false)
  const [total, setTotal] = useState(0)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [filter, setFilter] = useState<'all' | 'mine' | 'open' | 'ready' | 'settled'>('all')
  const [openMode, setOpenMode] = useState<'casual' | 'public' | 'named'>('casual')
  const [musicOn, setMusicOn] = useState(false)
  const [faucetOpen, setFaucetOpen] = useState(false)
  const faucetRef = useRef<HTMLDivElement>(null)
  const [tourOpen, setTourOpen] = useState(() => { try { return !localStorage.getItem('tavern-judge:tour-hide') } catch { return false } })
  const contentRef = useRef<HTMLDivElement>(null)
  // Bottom nav / tabs must also bring the section into view — the tab
  // content sits below the hero, so a bare setTab looked like a dead
  // button on mobile (Beny report 10 Dec).
  const goTab = (k: 'cases' | 'open' | 'how') => {
    setTab(k); setSelected(null)
    requestAnimationFrame(() => contentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  // Beny 10 Dec: checkbox "Don't show again" — checked = hidden on
  // future opens; unchecked = tour shows every open. Always reopenable
  // via the tour bar and the How section (bottom nav 🍻 How).
  const closeTour = (dontShowAgain = false) => {
    setTourOpen(false)
    try { dontShowAgain ? localStorage.setItem('tavern-judge:tour-hide', '1') : localStorage.removeItem('tavern-judge:tour-hide') } catch {}
  }
  const musicRef = useRef<{ ctx: AudioContext; timer: number; gain: GainNode } | null>(null)
  const providerRef = useRef<any>(null) // injected (desktop) or WalletConnect (mobile browser)
  const wcRef = useRef<any>(null)
  const noticeTimer = useRef<number | undefined>(undefined)

  // Faucet dropdown (top-bar 💧): close on outside tap/click or Escape.
  useEffect(() => {
    if (!faucetOpen) return
    const onPointerDown = (e: PointerEvent) => { if (!faucetRef.current?.contains(e.target as Node)) setFaucetOpen(false) }
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setFaucetOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('pointerdown', onPointerDown); document.removeEventListener('keydown', onKeyDown) }
  }, [faucetOpen])

  const showNotice = (kind: 'ok' | 'err', text: string, hash?: string) => {
    setNotice({ kind, text, hash }); window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), 15000)
  }

  // Spooky-but-cozy tavern loop, synthesized WebAudio (midi-style plucked
  // minor melody + low drone). Starts ONLY on the toggle tap (autoplay-safe),
  // low volume, toggle again to stop.
  const toggleMusic = () => {
    if (musicRef.current) {
      window.clearInterval(musicRef.current.timer)
      musicRef.current.gain.gain.linearRampToValueAtTime(0, musicRef.current.ctx.currentTime + 0.4)
      const ctx = musicRef.current.ctx; setTimeout(() => ctx.close().catch(() => {}), 500)
      musicRef.current = null; setMusicOn(false); return
    }
    const Ctx = window.AudioContext || (window as any).webkitAudioContext
    if (!Ctx) { showNotice('err', 'WebAudio not available in this browser.'); return }
    const ctx: AudioContext = new Ctx()
    const gain = ctx.createGain(); gain.gain.value = 0.045; gain.connect(ctx.destination)
    // D minor tavern tune: D F A G F E D C# D (Hz), plucked triangle + soft bass D/A
    const melody = [293.66, 349.23, 440, 392, 349.23, 329.63, 293.66, 277.18, 293.66, 0, 349.23, 293.66]
    const bass = [73.42, 0, 110, 0, 73.42, 0, 98, 0, 73.42, 0, 110, 0]
    let step = 0
    const pluck = (freq: number, vol: number, dur: number, type: OscillatorType) => {
      if (!freq) return
      const o = ctx.createOscillator(); const g = ctx.createGain()
      o.type = type; o.frequency.value = freq
      g.gain.setValueAtTime(vol, ctx.currentTime)
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur)
      o.connect(g); g.connect(gain); o.start(); o.stop(ctx.currentTime + dur)
    }
    const tick = () => { pluck(melody[step % melody.length], 0.5, 0.9, 'triangle'); pluck(bass[step % bass.length], 0.35, 1.4, 'sine'); step++ }
    tick(); const timer = window.setInterval(tick, 620)
    musicRef.current = { ctx, timer, gain }; setMusicOn(true)
  }

  const load = useCallback(async () => {
    try {
      const count: any = await readClient.readContract({ address: CONTRACT, functionName: 'get_case_count', args: [] })
      const totalCount = Number(count); setTotal(totalCount)
      if (totalCount === 0) { setCases([]); setLoadError(''); return }
      const offset = Math.max(0, totalCount - 50)
      const rows: any = await readClient.readContract({ address: CONTRACT, functionName: 'get_cases', args: [BigInt(offset), 50n] })
      const fresh = (rows as any[]).map(normCase)
      setCases((prev) => {
        const byId = new Map(prev.map((c) => [c.case_id, c]))
        fresh.forEach((c) => byId.set(c.case_id, c))
        const merged = [...byId.values()].sort((a, b) => b.case_id - a.case_id)
        try { localStorage.setItem('tavern-judge:cases-v3', JSON.stringify(merged)) } catch {}
        return merged
      }); setLoadError('')
    } catch (e: any) {
      setLoadError('Could not reach StudioNet right now. Showing last known cases — tap Refresh to retry.')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [load])
  const loadOlder = async () => {
    const oldest = cases.length ? Math.min(...cases.map((c) => c.case_id)) : 0
    if (oldest <= 0) return
    setLoadingOlder(true)
    try {
      const offset = Math.max(0, oldest - 50)
      const rows: any = await readClient.readContract({ address: CONTRACT, functionName: 'get_cases', args: [BigInt(offset), BigInt(oldest - offset)] })
      const older = (rows as any[]).map(normCase)
      setCases((prev) => { const byId = new Map(prev.map((c) => [c.case_id, c])); older.forEach((c) => byId.set(c.case_id, c)); return [...byId.values()].sort((a, b) => b.case_id - a.case_id) })
    } catch { showNotice('err', 'Could not load older cases — try Refresh.') } finally { setLoadingOlder(false) }
  }
  const openDetail = useCallback(async (id: number) => {
    setSelected(id)
    try { const url = new URL(window.location.href); url.searchParams.set('case', String(id)); window.history.replaceState(null, '', url) } catch {}
    try {
      const r: any = await readClient.readContract({ address: CONTRACT, functionName: 'get_case', args: [BigInt(id)] })
      const fresh = normCase(r)
      setCases((prev) => { const byId = new Map(prev.map((c) => [c.case_id, c])); byId.set(id, fresh); return [...byId.values()].sort((a, b) => b.case_id - a.case_id) })
    } catch { /* detail still shows last-known list data */ }
  }, [])
  useEffect(() => { const q = new URLSearchParams(window.location.search).get('case'); if (q !== null && /^\d+$/.test(q)) openDetail(Number(q)) }, [openDetail])
  // WalletConnect provider (mobile Chrome has no injected wallet).
  // Lazy dynamic import so desktop injected flow stays light.
  const initWalletConnect = async (): Promise<any> => {
    if (wcRef.current) return wcRef.current
    const { EthereumProvider } = await import('@walletconnect/ethereum-provider')
    const wc: any = await EthereumProvider.init({
      projectId: WC_PROJECT_ID,
      chains: [61999],
      optionalChains: [61999],
      rpcMap: { 61999: RPC },
      showQrModal: true,
      qrModalOptions: { themeMode: 'dark' },
      optionalMethods: ['wallet_addEthereumChain', 'wallet_switchEthereumChain', 'eth_sendTransaction', 'personal_sign'],
      metadata: {
        name: 'Tavern Judge',
        description: 'Settle it at the tavern — GenLayer StudioNet testnet. Testnet GEN only, no real monetary value.',
        url: 'https://tavern-judge.vercel.app',
        icons: ['https://tavern-judge.vercel.app/og-image.jpg'],
      },
    })
    wc.on?.('accountsChanged', (a: string[]) => setAccount(a?.[0] || ''))
    wc.on?.('disconnect', () => { if (providerRef.current === wc) { providerRef.current = null; setAccount('') } })
    wcRef.current = wc
    return wc
  }

  useEffect(() => {
    const eth = (window as any).ethereum
    if (eth) {
      providerRef.current = eth
      eth.request?.({ method: 'eth_accounts' }).then((a: string[]) => a?.[0] && setAccount(a[0])).catch(() => {})
      const onAcc = (a: string[]) => setAccount(a?.[0] || '')
      eth.on?.('accountsChanged', onAcc); return () => eth.removeListener?.('accountsChanged', onAcc)
    }
    // No injected wallet (e.g. mobile Chrome): restore a previous
    // WalletConnect session if one exists, without popping the modal.
    let cancelled = false
    initWalletConnect().then(async (wc) => {
      if (cancelled || !wc.session) return
      const accounts: string[] = wc.accounts || []
      if (accounts[0]) { providerRef.current = wc; setAccount(accounts[0]) }
    }).catch(() => { /* connect tap will retry and surface the error */ })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const refreshBalance = useCallback(async (addr = account) => {
    if (!addr) { setBalance(null); return }
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [addr, 'latest'] }) })
      const j = await r.json(); if (j.result) setBalance(BigInt(j.result))
    } catch {}
  }, [account])
  useEffect(() => { refreshBalance(); const t = setInterval(() => refreshBalance(), 30000); return () => clearInterval(t) }, [refreshBalance])

  const claimFaucet = async () => {
    let addr = account
    if (!addr) { addr = await connect() || ''; if (!addr) return }
    setClaiming(true)
    try {
      // Same sim_fundAccount RPC the Studio 💧 faucet button calls (docs: dapp-development-workflow).
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'sim_fundAccount', params: [addr, 10000000000000000000] }) })
      const j = await r.json()
      if (j.error) throw new Error(j.error.message || 'Faucet claim failed')
      showNotice('ok', '💧 10 test GEN claimed to your wallet. Testnet GEN only — no real monetary value.')
      setTimeout(() => refreshBalance(addr), 2500); setTimeout(() => refreshBalance(addr), 6000)
    } catch (e: any) { showNotice('err', e?.message || 'Faucet claim failed — try the Studio faucet instead.') }
    finally { setClaiming(false) }
  }

  const ensureChain = async (eth: any) => {
    try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN_HEX }] }) }
    catch (e: any) {
      // 4902 = chain unknown (injected). WalletConnect wallets surface
      // different codes/messages, so fall through to add-chain on any
      // switch failure, then switch again; only give up if add fails too.
      try {
        await eth.request({ method: 'wallet_addEthereumChain', params: [{ chainId: CHAIN_HEX, chainName: 'GenLayer StudioNet', nativeCurrency: { name: 'GEN', symbol: 'GEN', decimals: 18 }, rpcUrls: [RPC], blockExplorerUrls: [EXPLORER] }] })
        await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN_HEX }] }).catch(() => {})
      } catch { throw e }
    }
  }

  const connect = async (): Promise<string> => {
    try {
      let eth = (window as any).ethereum
      let accounts: string[]
      if (eth) {
        accounts = await eth.request({ method: 'eth_requestAccounts' })
      } else {
        // Mobile browser (Chrome/Safari): WalletConnect QR / deep-link
        // into the wallet app — no wallet browser needed.
        showNotice('ok', 'Opening WalletConnect — pick your wallet app…')
        eth = await initWalletConnect()
        accounts = await eth.enable()
      }
      if (!accounts?.[0]) throw new Error('No account returned by wallet')
      providerRef.current = eth
      await ensureChain(eth)
      setAccount(accounts[0]); showNotice('ok', `Connected ${short(accounts[0])} on StudioNet.`); return accounts[0] as string
    } catch (e: any) { showNotice('err', e?.message || 'Wallet connection failed'); return '' }
  }

  const write = async (label: string, functionName: string, args: any[], value = 0n) => {
    let acct = account
    if (!acct || !providerRef.current) { acct = await connect(); if (!acct) return null }
    const eth = providerRef.current
    if (!eth) { showNotice('err', 'Wallet not connected — tap Connect wallet first.'); return null }
    setBusy(`${label}…`)
    try {
      showNotice('ok', `${label}: switching wallet to StudioNet (61999)…`)
      await ensureChain(eth)
      const client: any = createClient({ chain: studionet as any, account: acct as any, provider: eth })
      showNotice('ok', `${label}: estimating fees…`)
      const est = await Promise.race([
        client.estimateTransactionFeesForWrite({ address: CONTRACT, functionName, args, value }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('fee-estimate-timeout')), 20000)),
      ]).catch(async (e: any) => {
        if (e?.message !== 'fee-estimate-timeout') throw e
        showNotice('ok', `${label}: fee estimate slow, using fallback preset…`)
        return client.estimateTransactionFees()
      })
      showNotice('ok', `${label}: check your wallet — signature popup should appear now 👛`)
      const hash = await client.writeContract({ address: CONTRACT, functionName, args, value, fees: { distribution: est.distribution, feeValue: est.feeValue } })
      showNotice('ok', `${label} submitted — waiting for validator decision…`, hash)
      await client.waitForTransactionReceipt({ hash, waitUntil: 'decided', retries: 80, interval: 3000 })
      showNotice('ok', `${label} decided on-chain. Payouts finalize shortly after — dispatched is not the same as paid.`, hash)
      await load(); refreshBalance(acct); return hash
    } catch (e: any) { showNotice('err', e?.shortMessage || e?.message || `${label} failed`); return null }
    finally { setBusy('') }
  }

  const visible = useMemo(() => cases.filter((c) => {
    if (filter === 'mine') return account && [c.party_a, c.party_b].some((a) => a.toLowerCase() === account.toLowerCase())
    if (filter === 'open') return c.status === 'OPEN'
    if (filter === 'ready') return c.status === 'READY'
    if (filter === 'settled') return c.status === 'SETTLED' || c.status === 'REFUNDED' || c.status === 'EXPIRED'
    return true
  }), [cases, filter, account])

  const sel = cases.find((c) => c.case_id === selected) || null
  const stats = { total: cases.length, open: cases.filter(c => c.status === 'OPEN').length, ready: cases.filter(c => c.status === 'READY').length, settled: cases.filter(c => c.status === 'SETTLED').length }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><img src="/mascot.webp" alt="Masked bandit tavern keeper" /><div><strong>Tavern Judge</strong><span>GenLayer StudioNet · testnet</span></div></div>
        <div className="topActions">
          <div className="faucetMenu" ref={faucetRef}>
            <button className="iconBtn" aria-haspopup="menu" aria-expanded={faucetOpen} aria-label="Test GEN faucet" title={account && balance !== null && balance < 10n ** 18n ? 'Balance is low — get free test GEN' : 'Get test GEN'} onClick={() => setFaucetOpen((o) => !o)}>💧{account && balance !== null && balance < 10n ** 18n && <span className="faucetDot" aria-hidden="true" />}</button>
            {faucetOpen && (
              <div className="faucetDropdown" role="menu" aria-label="Test GEN faucet">
                <div className="faucetInfo">
                  <strong>{account ? `🪙 ${balance === null ? '…' : fmtGen(balance)} GEN` : '🪙 Need test GEN to stake?'}</strong>
                  <span>Testnet GEN only — no real monetary value.{account && balance !== null && balance < 10n ** 18n ? ' Balance is low — claim free test GEN 👇' : ''}</span>
                </div>
                <button className="primary faucetItem" role="menuitem" disabled={claiming} onClick={() => { setFaucetOpen(false); claimFaucet() }}>{claiming ? 'Claiming…' : '💧 Get 10 test GEN'}</button>
                <a className="faucetItem faucetLink" role="menuitem" href={STUDIO_FAUCET} target="_blank" rel="noreferrer" onClick={() => setFaucetOpen(false)}>Studio faucet ↗</a>
              </div>
            )}
          </div>
          <button className={`iconBtn${musicOn ? ' on' : ''}`} aria-pressed={musicOn} aria-label={musicOn ? 'Turn tavern music off' : 'Play tavern music'} title="Spooky tavern background music (synthesized, low volume)" onClick={toggleMusic}>{musicOn ? '🔇' : '🎵'}</button>
          <button className="walletBtn" title={account ? 'Copy your address' : undefined} onClick={async () => { if (account) { const ok = await copyText(account); showNotice(ok ? 'ok' : 'err', ok ? `Address copied: ${short(account)}` : 'Copy failed — long-press to copy manually.') } else connect() }}>{account ? `📋 ${short(account)}` : 'Connect wallet'}</button>
        </div>
      </header>

      <section className="hero">
        <img className="heroImg" src="/mascot.webp" alt="" />
        <div>
          <p className="pill">🏴‍☠️ Robin Hood rules · no fee · no admin</p>
          <h1>Settle it at the tavern.</h1>
          <p>Both sides stake exactly the same GEN and tell their story. GenLayer validators run the AI judge independently and agree on the verdict: <b>A</b>, <b>B</b>, or <b>SPLIT</b>.</p>
          <div className="heroBtns">
            <button className="primary" onClick={() => goTab('open')}>⚖️ Open a case</button>
            <button className="ghost" onClick={() => setTourOpen(true)}>🍻 30-second tour</button>
          </div>
          <div className="stats"><span>{stats.total} cases</span><span>{stats.open} awaiting</span><span>{stats.ready} ready</span><span>{stats.settled} settled</span></div>
        </div>
      </section>

      <section className="tourBar" aria-label="Tutorial and modes">
        <button className="tourBtn" onClick={() => setTourOpen(true)}>🍻 New at the tavern? <b>30-second tour ›</b></button>
        <div className="modeChips">
          <button onClick={() => { setOpenMode('casual'); goTab('open') }}>🍻 Casual · free</button>
          <button onClick={() => { setOpenMode('public'); goTab('open') }}>🌐 Public</button>
          <button onClick={() => { setOpenMode('named'); goTab('open') }}>🎯 Direct</button>
        </div>
      </section>

      {notice && <div className={`notice ${notice.kind}`} role="status"><span>{notice.text}</span>{notice.hash && <a href={`${EXPLORER}/tx/${notice.hash}`} target="_blank" rel="noreferrer">View transaction ↗</a>}<button aria-label="Close" onClick={() => setNotice(null)}>×</button></div>}
      {loadError && <div className="notice err"><span>{loadError}</span><button onClick={load}>Refresh</button></div>}

      <div ref={contentRef} className="contentAnchor" />
      <nav className="tabs" aria-label="Main">
        {([['cases', '⚖️ Cases'], ['open', '＋ Open case'], ['how', '🍻 How it works']] as const).map(([k, label]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => goTab(k)}>{label}</button>
        ))}
      </nav>

      {tab === 'cases' && (
        <main>
          <div className="filters">
            {([['all', 'All'], ['mine', 'Mine'], ['open', 'Awaiting'], ['ready', 'Ready'], ['settled', 'Settled']] as const).map(([k, l]) => (
              <button key={k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{l}</button>
            ))}
            <button className="refresh" onClick={load}>↻ Refresh</button>
          </div>
          {loading ? <div className="skeleton">Pouring the ale… loading cases from StudioNet</div>
            : visible.length === 0 ? <div className="empty">No cases here yet. Open the first dispute at the tavern 🍻</div>
            : <div className="grid">{visible.map((c) => <CaseCard key={c.case_id} c={c} account={account} onOpen={() => openDetail(c.case_id)} />)}</div>}
          {filter === 'mine' && !account && <div className="empty">Connect your wallet to see your cases.</div>}
          {cases.length > 0 && Math.min(...cases.map((c) => c.case_id)) > 0 && <button className="ghost wide" disabled={loadingOlder} onClick={loadOlder}>{loadingOlder ? 'Loading older cases…' : `Load older cases (${cases.length} of ${total || '…'} shown)`}</button>}
        </main>
      )}

      {tab === 'open' && <OpenCase key={openMode} initialMode={openMode} account={account} connect={connect} busy={busy} write={write} done={() => goTab('cases')} />}
      {tab === 'how' && <How replayTour={() => setTourOpen(true)} />}

      {sel && <CaseDetail showNotice={showNotice} c={sel} account={account} busy={busy} write={write} close={() => { setSelected(null); try { const url = new URL(window.location.href); url.searchParams.delete('case'); window.history.replaceState(null, '', url) } catch {} }} connect={connect} />}

      <p className="disclaimer">⚠️ StudioNet testnet only — GEN here has no real monetary value. The AI verdict is consensus of GenLayer validator LLMs, not a court or legal arbitration. Claims and evidence are public on-chain: never put private data in them. Payout status “dispatched” means the transfer was emitted; it lands after finalization.</p>
      <footer>
        <span>🏴‍☠️ Tavern Judge · built by Bandit</span>
        <a href="https://github.com/Beny25/tavern-judge" target="_blank" rel="noreferrer">GitHub</a>
        <a href="https://x.com/Alidepok1" target="_blank" rel="noreferrer">X (Twitter)</a>
        <a href={`${EXPLORER}/address/${CONTRACT}`} target="_blank" rel="noreferrer">Contract ↗</a>
      </footer>
      {tourOpen && <Tour onClose={closeTour} start={(m: any, hide: boolean) => { closeTour(hide); setOpenMode(m); goTab('open') }} />}
      <nav className="bottomNav">
        <button className={tab === 'cases' ? 'active' : ''} onClick={() => goTab('cases')}>⚖️<span>Cases</span></button>
        <button className={tab === 'open' ? 'active' : ''} onClick={() => goTab('open')}>＋<span>Open</span></button>
        <button className={tab === 'how' ? 'active' : ''} onClick={() => goTab('how')}>🍻<span>How</span></button>
      </nav>
    </div>
  )
}


// Compact intro carousel like Tavern Dice Duel: shown once (localStorage),
// skippable, reopenable from the tour bar — saves the page space the old
// always-open tutorial block took.
const TOUR_STEPS = [
  { title: '🍻 Welcome to the tavern', body: 'Two people, one dispute, equal stakes. A GenLayer AI judge hears both sides and decides A, B, or SPLIT. No fee, no admin — the tavern takes nothing.' },
  { title: '1 · Connect + faucet', body: 'Connect your wallet (mobile browser works via WalletConnect), then tap the 💧 icon at the top and choose “Get 10 test GEN”. StudioNet testnet only — GEN here has no real monetary value.' },
  { title: '2 · Pick a mode', body: '🍻 Casual: practice free, no stake. 🌐 Public challenge: open table, first wallet to match your stake is Party B. 🎯 Direct: challenge one specific wallet.' },
  { title: '3 · Tell your story, any language 🌍', body: 'Claim + evidence in English, Bahasa Indonesia, anything — the judge reads it and reasons back in your language. Everything is public on-chain, so no private data.' },
  { title: '4 · Judge decides ⚖️', body: 'Opponent answers with the exact same stake, anyone calls settle, and GenLayer validators independently agree on the verdict. Winner takes both stakes, SPLIT refunds each side.' },
]
function Tour({ onClose, start }: any) {
  const [step, setStep] = useState(0)
  const [dontShow, setDontShow] = useState(false)
  const last = step === TOUR_STEPS.length - 1
  return (
    <div className="overlay" onClick={() => onClose(dontShow)}>
      <div className="sheet tourSheet" role="dialog" aria-label="Tavern Judge tour" onClick={e => e.stopPropagation()}>
        <button className="closeX" aria-label="Close tour" onClick={() => onClose(dontShow)}>×</button>
        <p className="caseNo">Step {step + 1} of {TOUR_STEPS.length}</p>
        <h2>{TOUR_STEPS[step].title}</h2>
        <p className="tourBody">{TOUR_STEPS[step].body}</p>
        <div className="tourDots">{TOUR_STEPS.map((_, i) => <span key={i} className={i === step ? 'on' : ''} />)}</div>
        {last && <div className="modeChips tourModes">
          <button onClick={() => start('casual', dontShow)}>🍻 Casual · free</button>
          <button onClick={() => start('public', dontShow)}>🌐 Public</button>
          <button onClick={() => start('named', dontShow)}>🎯 Direct</button>
        </div>}
        <label className="tourCheck"><input type="checkbox" checked={dontShow} onChange={e => setDontShow(e.target.checked)} /> Don’t show again <span>(unchecked = tour shows every open; reopen anytime via 🍻 How)</span></label>
        <div className="heroBtns tourBtns">
          <button className="ghost" onClick={() => onClose(dontShow)}>Skip</button>
          {step > 0 && <button className="ghost" onClick={() => setStep(step - 1)}>Back</button>}
          {last
            ? <button className="primary" onClick={() => onClose(dontShow)}>⚖️ Enter the tavern</button>
            : <button className="primary" onClick={() => setStep(step + 1)}>Next ›</button>}
        </div>
      </div>
    </div>
  )
}

function CaseCard({ c, account, onOpen }: { c: CaseT; account: string; onOpen: () => void }) {
  const mine = account && [c.party_a, c.party_b].some(a => a.toLowerCase() === account.toLowerCase())
  return (
    <button className="card" onClick={onOpen}>
      <div className="cardTop"><span className="caseNo">Case #{c.case_id}</span>{c.is_casual && <span className="badge casual">🍻 Casual · practice</span>}{c.is_public && <span className="badge public">🌐 Public challenge</span>}<span className={`badge ${c.status.toLowerCase()}`}>{isPublicOpen(c) ? '🌐 Waiting for a challenger' : statusLabel[c.status] || c.status}</span></div>
      <h3>{c.title}</h3>
      <p className="versus"><span>A {short(c.party_a)}</span><b>vs</b><span>{isZero(c.party_b) ? 'B — waiting for a challenger…' : `B ${short(c.party_b)}`}</span>{mine && <em>· yours</em>}</p>
      <div className="cardMeta"><span>{c.is_casual ? '🍻 No stake — practice verdict' : `🪙 ${fmtGen(c.stake)} GEN each`}</span><span>{c.status === 'SETTLED' ? `Verdict ${c.verdict} · ${c.confidence}%` : timeLeft(c.deadline)}</span></div>
      {c.status === 'SETTLED' && <p className="reasoning">“{c.reasoning}”</p>}
    </button>
  )
}

function OpenCase({ account, connect, busy, write, done, initialMode }: any) {
  const [mode, setMode] = useState<'casual' | 'public' | 'named'>(initialMode || 'casual')
  const [f, setF] = useState({ opponent: '', title: '', claim: '', evidence: '', stake: '1', window: '86400' })
  const set = (k: string, v: string) => setF({ ...f, [k]: v })
  const casual = mode === 'casual'
  const submit = async () => {
    const opp = f.opponent.trim()
    if (mode === 'named' || (casual && opp)) {
      if (!/^0x[0-9a-fA-F]{40}$/.test(opp)) { alert('Opponent must be a valid 0x address'); return }
      if (account && opp.toLowerCase() === account.toLowerCase()) { alert('Opponent must differ from you — you cannot dispute yourself'); return }
    }
    if (casual) {
      const h = await write('Open casual dispute', 'open_casual_case', [opp || ZERO, f.title, f.claim, f.evidence, BigInt(f.window)], 0n)
      if (h) done()
      return
    }
    let stake: bigint; try { stake = parseGen(f.stake) } catch (e: any) { alert(e.message); return }
    if (stake < 10n ** 15n || stake > 100n * 10n ** 18n) { alert('Stake must be between 0.001 and 100 GEN'); return }
    const opponent = mode === 'public' ? ZERO : opp
    const h = await write(mode === 'public' ? 'Open public challenge' : 'Open direct challenge', 'open_case', [opponent, f.title, f.claim, f.evidence, BigInt(f.window)], stake)
    if (h) done()
  }
  return (
    <main className="panel">
      <h2>⚖️ Open a case</h2>
      <div className="filters" role="tablist" aria-label="Case mode">
        <button className={mode === 'casual' ? 'active' : ''} onClick={() => setMode('casual')}>🍻 Casual · free practice</button>
        <button className={mode === 'public' ? 'active' : ''} onClick={() => setMode('public')}>🌐 Public challenge</button>
        <button className={mode === 'named' ? 'active' : ''} onClick={() => setMode('named')}>🎯 Direct challenge</button>
      </div>
      {casual
        ? <p className="muted">🍻 <b>Casual dispute — learn without staking.</b> No GEN is locked and there is no payout; the AI judge still hears both sides and gives a practice verdict. Leave the opponent blank for a public practice table, or name one wallet. One casual case per wallet every 5 minutes (anti-spam). Your claim and evidence are public before B answers.</p>
        : <p className="muted">You stake first. Your opponent must match the exact same stake to accept — symmetric, Robin Hood style. If nobody accepts before the deadline, you reclaim your stake.</p>}
      {!account && <button className="primary wide" onClick={connect}>Connect wallet first</button>}
      {mode === 'public'
        ? <p className="muted">🌐 No address needed: your challenge appears in the public list and the <b>first wallet to match your stake becomes Party B</b> — share the case link after opening. Honest note: your claim and evidence are public before B stakes, so a challenger argues with full knowledge of your hand. You cannot accept your own challenge.</p>
        : <label>{casual ? 'Opponent address (optional — blank = public practice table)' : 'Opponent address (Party B)'}<input value={f.opponent} onChange={e => set('opponent', e.target.value)} placeholder="0x…" autoComplete="off" /></label>}
      <p className="muted">🌍 <b>Multilingual:</b> write your claim and evidence in any language — English, Bahasa Indonesia, anything. The AI judge reads it and writes its reasoning back in your language.</p>
      <label>Title <span>{f.title.length}/120</span><input value={f.title} maxLength={120} onChange={e => set('title', e.target.value)} placeholder="Who paid for the tavern round?" /></label>
      <label>Your claim <span>{f.claim.length}/1000</span><textarea value={f.claim} maxLength={1000} rows={3} onChange={e => set('claim', e.target.value)} placeholder="State what happened and what you are owed — any language 🌍" /></label>
      <label>Your evidence <span>{f.evidence.length}/2000 · public on-chain</span><textarea value={f.evidence} maxLength={2000} rows={4} onChange={e => set('evidence', e.target.value)} placeholder="Receipts, timestamps, witnesses — text only, no private data." /></label>
      <div className="row">
        {!casual && <label>Stake (GEN)<input value={f.stake} inputMode="decimal" onChange={e => set('stake', e.target.value)} /></label>}
        <label>Response window<select value={f.window} onChange={e => set('window', e.target.value)}><option value="3600">1 hour</option><option value="21600">6 hours</option><option value="86400">1 day</option><option value="259200">3 days</option><option value="604800">7 days</option></select></label>
      </div>
      <button className="primary wide" disabled={!!busy || !f.title || !f.claim || !f.evidence} onClick={submit}>{busy || (casual ? '🍻 Open casual dispute (free)' : mode === 'public' ? '🌐 Stake & open public challenge' : '🎯 Stake & open direct challenge')}</button>
    </main>
  )
}

function CaseDetail({ c, account, busy, write, close, connect, showNotice }: any) {
  const [claim, setClaim] = useState(''); const [evidence, setEvidence] = useState(''); const [newEvidence, setNewEvidence] = useState('')
  const me = account?.toLowerCase(); const isA = me === c.party_a.toLowerCase(); const isB = !isZero(c.party_b) && me === c.party_b.toLowerCase()
  const publicOpen = isPublicOpen(c)
  const canAccept = c.status === 'OPEN' && account && (isB || (publicOpen && !isA))
  const expired = Date.now() / 1000 > c.deadline
  return (
    <div className="overlay" onClick={close}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <button className="closeX" aria-label="Close" onClick={close}>×</button>
        <p className="caseNo">Case #{c.case_id}{c.is_casual ? ' · 🍻 Casual practice' : ''}{c.is_public ? ' · 🌐 Public challenge' : ''} · {publicOpen ? '🌐 Waiting for a challenger' : statusLabel[c.status] || c.status} · {timeLeft(c.deadline)}</p>
        <h2>{c.title}</h2>
        <p className="muted">{c.is_casual ? '🍻 Casual practice — no stake locked, no payout, verdict for learning' : `🪙 ${fmtGen(c.stake)} GEN staked by each side · pot ${fmtGen(BigInt(c.stake) * 2n)} GEN · no fee`}</p>
        <div className="heroBtns">
          <button className="ghost" onClick={async () => showNotice(await copyText(`${window.location.origin}${window.location.pathname}?case=${c.case_id}`) ? 'ok' : 'err', publicOpen ? 'Challenge link copied — share it, first to accept becomes Party B 📨' : 'Case link copied — send it to your opponent 📨')}>📋 Copy case link</button>
          <button className="ghost" onClick={async () => showNotice(await copyText(c.party_a) ? 'ok' : 'err', `Party A address copied: ${short(c.party_a)}`)}>📋 A address</button>
          {!isZero(c.party_b) && <button className="ghost" onClick={async () => showNotice(await copyText(c.party_b) ? 'ok' : 'err', `Party B address copied: ${short(c.party_b)}`)}>📋 B address</button>}
        </div>
        <div className="sides">
          <section><h3>Party A {isA && '(you)'}</h3><p className="addr">{short(c.party_a)}</p><b>Claim</b><p>{c.claim_a}</p><b>Evidence</b><p>{c.evidence_a}</p></section>
          <section><h3>Party B {isB && '(you)'}</h3>{isZero(c.party_b) ? <p className="muted">🌐 Waiting for a challenger — the first wallet to match the stake takes this seat.</p> : <><p className="addr">{short(c.party_b)}</p>{c.claim_b ? <><b>Claim</b><p>{c.claim_b}</p><b>Evidence</b><p>{c.evidence_b}</p></> : <p className="muted">Has not accepted yet.</p>}</>}</section>
        </div>

        {c.status === 'SETTLED' && (
          <div className="verdict">
            <h3>⚖️ Verdict: {c.verdict === 'SPLIT' ? (c.is_casual ? 'SPLIT — evenly balanced' : 'SPLIT — stakes refunded') : c.is_casual ? `Party ${c.verdict} wins the argument` : `Party ${c.verdict} wins the pot`}</h3>
            <p>Judge confidence {c.confidence}%</p><p>“{c.reasoning}”</p>
            <p className="muted">{c.is_casual ? '🍻 Casual practice verdict — no GEN was staked, so there is no payout.' : `Payout status: ${c.payout_status === 'PAYOUT_DISPATCHED' ? 'dispatched — lands after finalization (check the explorer)' : c.payout_status || '—'}`}</p>
          </div>
        )}
        {c.status === 'REFUNDED' && <div className="verdict"><h3>↩️ Refunded</h3><p>Party B never accepted, so Party A reclaimed the stake. Payout dispatched — lands after finalization.</p></div>}
        {c.status === 'EXPIRED' && <div className="verdict"><h3>🍂 Expired</h3><p>Nobody accepted this casual practice case before the deadline. Nothing was staked, nothing to refund.</p></div>}

        {!account && (c.status === 'OPEN' || c.status === 'READY') && <button className="primary wide" onClick={connect}>Connect wallet to act</button>}

        {canAccept && !expired && (
          <div className="actionBox"><h3>{c.is_casual ? '🍻 Accept the casual dispute (free)' : publicOpen ? '🌐 Accept the public challenge' : 'Accept & match the stake'}</h3>
            {publicOpen && <p className="muted">First to accept becomes Party B.{c.is_casual ? ' No stake — practice verdict only.' : ' Stake must match exactly; if someone beat you to the seat, your transaction reverts and your GEN is not escrowed.'}</p>}
            <label>Your counter-claim <span>{claim.length}/1000</span><textarea rows={3} maxLength={1000} value={claim} onChange={e => setClaim(e.target.value)} /></label>
            <label>Your evidence <span>{evidence.length}/2000 · public</span><textarea rows={4} maxLength={2000} value={evidence} onChange={e => setEvidence(e.target.value)} /></label>
            <button className="primary wide" disabled={!!busy || !claim || !evidence} onClick={() => write('Accept case', 'accept_case', [BigInt(c.case_id), claim, evidence], BigInt(c.stake))}>{busy || (c.is_casual ? '🍻 Accept for free & answer' : `Stake ${fmtGen(c.stake)} GEN & accept`)}</button>
          </div>
        )}
        {c.status === 'OPEN' && !expired && account && !canAccept && (publicOpen
          ? <p className="muted">🌐 Your public challenge is live — share the case link above; the first wallet to match your stake becomes Party B. You cannot accept your own challenge.</p>
          : <p className="muted">⏳ Waiting for Party B ({short(c.party_b)}) to accept — only the named opponent can accept. Send them the case link above 📨</p>)}
        {c.status === 'OPEN' && expired && <button className="primary wide" disabled={!!busy} onClick={() => write('Reclaim stake', 'reclaim_timeout', [BigInt(c.case_id)])}>{busy || (c.is_casual ? 'Deadline passed — close casual case' : 'Deadline passed — reclaim stake to Party A')}</button>}
        {c.status === 'READY' && (
          <div className="actionBox"><h3>{c.is_casual ? 'Both sides have spoken' : 'Both sides have staked'}</h3>
            <p className="muted">Anyone can call the judge. Validators each run the prompt independently and must agree on A, B, or SPLIT.</p>
            <button className="primary wide" disabled={!!busy} onClick={() => write('Settle case', 'settle', [BigInt(c.case_id)])}>{busy || '⚖️ Call the tavern judge'}</button>
          </div>
        )}
        {(c.status === 'OPEN' || c.status === 'READY') && (isA || (isB && c.status === 'READY')) && !expired && (
          <div className="actionBox"><h3>Update your evidence</h3>
            <label>New evidence <span>{newEvidence.length}/2000</span><textarea rows={3} maxLength={2000} value={newEvidence} onChange={e => setNewEvidence(e.target.value)} /></label>
            <button className="ghost wide" disabled={!!busy || !newEvidence} onClick={() => write('Update evidence', 'submit_evidence', [BigInt(c.case_id), newEvidence])}>Submit evidence</button>
          </div>
        )}
        <a className="explorerLink" href={`${EXPLORER}/address/${CONTRACT}`} target="_blank" rel="noreferrer">Contract on StudioNet explorer ↗</a>
      </div>
    </div>
  )
}

function How({ replayTour }: any) {
  return (
    <main className="panel how">
      <h2>🍻 How Tavern Judge works</h2>
      <button className="primary" onClick={replayTour}>🍻 Replay the 30-second tour</button>
      <ol>
        <li><b>Pick a mode</b> — 🍻 <b>Casual</b> (free practice, no stake, no payout), 🌐 <b>Public challenge</b> (open table, first to match the stake is Party B), or 🎯 <b>Direct challenge</b> (one named wallet).</li>
        <li><b>Open</b> — Party A writes a claim + evidence in <b>any language</b> 🌍 and stakes GEN (except casual, which stakes nothing).</li>
        <li><b>Accept</b> — Party B (the named opponent, or the first wallet to take a public challenge) stakes <i>exactly the same</i> and answers with a counter-claim. Symmetric stakes, no rich-side advantage. A public challenger sees A's evidence before staking, so they argue with full knowledge — choose the mode knowingly.</li>
        <li><b>Judge</b> — anyone calls settle. GenLayer validators each run the AI judge prompt independently; consensus is on the verdict enum only: <b>A</b>, <b>B</b>, or <b>SPLIT</b>.</li>
        <li><b>Payout</b> — winner takes both stakes, SPLIT refunds each side. Casual cases pay nothing — the verdict itself is the prize. No platform fee, and there is no admin who can touch the escrow — not even the deployer.</li>
        <li><b>Timeout</b> — if nobody accepts before the deadline, A reclaims the stake (casual cases simply expire).</li>
        <li><b>Multilingual</b> 🌍 — claims and evidence can be in any language; the judge reasons back in the language of the claims. A real Indonesian casual case settled with Indonesian reasoning.</li>
      </ol>
      <h3>Honest limits</h3>
      <ul>
        <li>StudioNet testnet: GEN has no real value. This is not a court or legal arbitration.</li>
        <li>Evidence is public on-chain text. The judge treats it as untrusted data (prompt-injection resistant, never proven impossible).</li>
        <li>“Payout dispatched” means the transfer was emitted; it lands after finalization.</li>
        <li>Need test GEN? Tap the 💧 icon at the top and choose “Get 10 test GEN” (or the official Studio faucet) — it calls the same StudioNet faucet RPC as the Studio 💧 button. Testnet GEN only, no real monetary value.</li>
      </ul>
    </main>
  )
}
