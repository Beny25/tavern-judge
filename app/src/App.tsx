import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from 'genlayer-js'
import { studionet } from 'genlayer-js/chains'

const CONTRACT = '0xF19aCfB5B11E4f8d370d0aff58C42a45743F2486' as const // v2 public challenge; v1 archive 0xC8eFc9b29438CE4574136447d5366CFd109435a2 (2 settled cases)
const ZERO = '0x0000000000000000000000000000000000000000'
const EXPLORER = 'https://explorer-studio.genlayer.com'
const CHAIN_HEX = '0xf22f' // 61999 (was 0xf23f=62015 — wrong chain, wallet silently rejected txs)
const STUDIO_FAUCET = 'https://studio.genlayer.com' // StudioNet faucet is built-in: 💧 button in the Studio account selector (docs.genlayer.com/developers/networks)
const RPC = 'https://studio.genlayer.com/api'

type CaseT = {
  case_id: number; party_a: string; party_b: string; title: string
  claim_a: string; evidence_a: string; claim_b: string; evidence_b: string
  stake: string; created_at: number; deadline: number; status: string
  verdict: string; confidence: number; reasoning: string; payout_status: string; is_public?: boolean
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
const statusLabel: Record<string, string> = { OPEN: '⏳ Awaiting opponent', READY: '⚖️ Ready to settle', SETTLED: '🎓 Settled', REFUNDED: '↩️ Refunded' }
const isZero = (a?: string) => !a || a.toLowerCase() === ZERO
const isPublicOpen = (c: CaseT) => c.status === 'OPEN' && isZero(c.party_b)

export default function App() {
  const [cases, setCases] = useState<CaseT[]>(() => { try { return JSON.parse(localStorage.getItem('tavern-judge:cases-v2') || '[]') } catch { return [] } })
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
  const noticeTimer = useRef<number | undefined>(undefined)

  const showNotice = (kind: 'ok' | 'err', text: string, hash?: string) => {
    setNotice({ kind, text, hash }); window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), 15000)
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
        try { localStorage.setItem('tavern-judge:cases-v2', JSON.stringify(merged)) } catch {}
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
  useEffect(() => {
    const eth = (window as any).ethereum
    eth?.request?.({ method: 'eth_accounts' }).then((a: string[]) => a?.[0] && setAccount(a[0])).catch(() => {})
    const onAcc = (a: string[]) => setAccount(a?.[0] || '')
    eth?.on?.('accountsChanged', onAcc); return () => eth?.removeListener?.('accountsChanged', onAcc)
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

  const connect = async (): Promise<string> => {
    const eth = (window as any).ethereum
    if (!eth) { showNotice('err', 'No wallet found. Open this page in a wallet browser (MetaMask / Rabby / Bitget).'); return '' }
    try {
      const accounts = await eth.request({ method: 'eth_requestAccounts' })
      try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN_HEX }] }) }
      catch (e: any) {
        if (e?.code === 4902) await eth.request({ method: 'wallet_addEthereumChain', params: [{ chainId: CHAIN_HEX, chainName: 'GenLayer StudioNet', nativeCurrency: { name: 'GEN', symbol: 'GEN', decimals: 18 }, rpcUrls: ['https://studio.genlayer.com/api'], blockExplorerUrls: [EXPLORER] }] })
        else throw e
      }
      setAccount(accounts[0]); showNotice('ok', `Connected ${short(accounts[0])} on StudioNet.`); return accounts[0] as string
    } catch (e: any) { showNotice('err', e?.message || 'Wallet connection failed'); return '' }
  }

  const ensureChain = async (eth: any) => {
    try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN_HEX }] }) }
    catch (e: any) {
      if (e?.code === 4902) await eth.request({ method: 'wallet_addEthereumChain', params: [{ chainId: CHAIN_HEX, chainName: 'GenLayer StudioNet', nativeCurrency: { name: 'GEN', symbol: 'GEN', decimals: 18 }, rpcUrls: ['https://studio.genlayer.com/api'], blockExplorerUrls: [EXPLORER] }] })
      else throw e
    }
  }

  const write = async (label: string, functionName: string, args: any[], value = 0n) => {
    const eth = (window as any).ethereum
    if (!eth) { showNotice('err', 'No wallet found. Open this page in a wallet browser (MetaMask / Rabby / Bitget).'); return null }
    let acct = account
    if (!acct) { acct = await connect(); if (!acct) return null }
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
    if (filter === 'settled') return c.status === 'SETTLED' || c.status === 'REFUNDED'
    return true
  }), [cases, filter, account])

  const sel = cases.find((c) => c.case_id === selected) || null
  const stats = { total: cases.length, open: cases.filter(c => c.status === 'OPEN').length, ready: cases.filter(c => c.status === 'READY').length, settled: cases.filter(c => c.status === 'SETTLED').length }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><img src="/mascot.webp" alt="Masked bandit tavern keeper" /><div><strong>Tavern Judge</strong><span>GenLayer StudioNet · testnet</span></div></div>
        <button className="walletBtn" title={account ? 'Copy your address' : undefined} onClick={async () => { if (account) { const ok = await copyText(account); showNotice(ok ? 'ok' : 'err', ok ? `Address copied: ${short(account)}` : 'Copy failed — long-press to copy manually.') } else connect() }}>{account ? `📋 ${short(account)}` : 'Connect wallet'}</button>
      </header>
      <section className="faucetBar" aria-label="Test GEN faucet">
        <div className="faucetInfo">
          <strong>{account ? `🪙 ${balance === null ? '…' : fmtGen(balance)} GEN` : '🪙 Need test GEN to stake?'}</strong>
          <span>Testnet GEN only — no real monetary value.{account && balance !== null && balance < 10n ** 18n ? ' Balance is low — claim free test GEN 👉' : ''}</span>
        </div>
        <div className="faucetBtns">
          <button className="primary" disabled={claiming} onClick={claimFaucet}>{claiming ? 'Claiming…' : '💧 Get 10 test GEN'}</button>
          <a className="faucetLink" href={STUDIO_FAUCET} target="_blank" rel="noreferrer">Studio faucet ↗</a>
        </div>
      </section>

      <section className="hero">
        <img className="heroImg" src="/mascot.webp" alt="" />
        <div>
          <p className="pill">🏴‍☠️ Robin Hood rules · no fee · no admin</p>
          <h1>Settle it at the tavern.</h1>
          <p>Both sides stake exactly the same GEN and tell their story. GenLayer validators run the AI judge independently and agree on the verdict: <b>A</b>, <b>B</b>, or <b>SPLIT</b>.</p>
          <div className="heroBtns">
            <button className="primary" onClick={() => setTab('open')}>⚖️ Open a case</button>
            <button className="ghost" onClick={() => setTab('how')}>How it works</button>
          </div>
          <div className="stats"><span>{stats.total} cases</span><span>{stats.open} awaiting</span><span>{stats.ready} ready</span><span>{stats.settled} settled</span></div>
        </div>
      </section>

      {notice && <div className={`notice ${notice.kind}`} role="status"><span>{notice.text}</span>{notice.hash && <a href={`${EXPLORER}/tx/${notice.hash}`} target="_blank" rel="noreferrer">View transaction ↗</a>}<button aria-label="Close" onClick={() => setNotice(null)}>×</button></div>}
      {loadError && <div className="notice err"><span>{loadError}</span><button onClick={load}>Refresh</button></div>}

      <nav className="tabs" aria-label="Main">
        {([['cases', '⚖️ Cases'], ['open', '＋ Open case'], ['how', '🍻 How it works']] as const).map(([k, label]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>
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

      {tab === 'open' && <OpenCase account={account} connect={connect} busy={busy} write={write} done={() => setTab('cases')} />}
      {tab === 'how' && <How />}

      {sel && <CaseDetail showNotice={showNotice} c={sel} account={account} busy={busy} write={write} close={() => { setSelected(null); try { const url = new URL(window.location.href); url.searchParams.delete('case'); window.history.replaceState(null, '', url) } catch {} }} connect={connect} />}

      <p className="disclaimer">⚠️ StudioNet testnet only — GEN here has no real monetary value. The AI verdict is consensus of GenLayer validator LLMs, not a court or legal arbitration. Claims and evidence are public on-chain: never put private data in them. Payout status “dispatched” means the transfer was emitted; it lands after finalization.</p>
      <footer>
        <span>🏴‍☠️ Tavern Judge · built by Bandit</span>
        <a href="https://github.com/Beny25/tavern-judge" target="_blank" rel="noreferrer">GitHub</a>
        <a href="https://x.com/Alidepok1" target="_blank" rel="noreferrer">X (Twitter)</a>
        <a href={`${EXPLORER}/address/${CONTRACT}`} target="_blank" rel="noreferrer">Contract ↗</a>
      </footer>
      <nav className="bottomNav">
        <button className={tab === 'cases' ? 'active' : ''} onClick={() => setTab('cases')}>⚖️<span>Cases</span></button>
        <button className={tab === 'open' ? 'active' : ''} onClick={() => setTab('open')}>＋<span>Open</span></button>
        <button className={tab === 'how' ? 'active' : ''} onClick={() => setTab('how')}>🍻<span>How</span></button>
      </nav>
    </div>
  )
}

function CaseCard({ c, account, onOpen }: { c: CaseT; account: string; onOpen: () => void }) {
  const mine = account && [c.party_a, c.party_b].some(a => a.toLowerCase() === account.toLowerCase())
  return (
    <button className="card" onClick={onOpen}>
      <div className="cardTop"><span className="caseNo">Case #{c.case_id}</span>{c.is_public && <span className="badge public">🌐 Public challenge</span>}<span className={`badge ${c.status.toLowerCase()}`}>{isPublicOpen(c) ? '🌐 Waiting for a challenger' : statusLabel[c.status] || c.status}</span></div>
      <h3>{c.title}</h3>
      <p className="versus"><span>A {short(c.party_a)}</span><b>vs</b><span>{isZero(c.party_b) ? 'B — waiting for a challenger…' : `B ${short(c.party_b)}`}</span>{mine && <em>· yours</em>}</p>
      <div className="cardMeta"><span>🪙 {fmtGen(c.stake)} GEN each</span><span>{c.status === 'SETTLED' ? `Verdict ${c.verdict} · ${c.confidence}%` : timeLeft(c.deadline)}</span></div>
      {c.status === 'SETTLED' && <p className="reasoning">“{c.reasoning}”</p>}
    </button>
  )
}

function OpenCase({ account, connect, busy, write, done }: any) {
  const [mode, setMode] = useState<'named' | 'public'>('named')
  const [f, setF] = useState({ opponent: '', title: '', claim: '', evidence: '', stake: '1', window: '86400' })
  const set = (k: string, v: string) => setF({ ...f, [k]: v })
  const submit = async () => {
    if (mode === 'named') {
      if (!/^0x[0-9a-fA-F]{40}$/.test(f.opponent.trim())) { alert('Opponent must be a valid 0x address'); return }
      if (account && f.opponent.trim().toLowerCase() === account.toLowerCase()) { alert('Opponent must differ from you — you cannot dispute yourself'); return }
    }
    let stake: bigint; try { stake = parseGen(f.stake) } catch (e: any) { alert(e.message); return }
    if (stake < 10n ** 15n || stake > 100n * 10n ** 18n) { alert('Stake must be between 0.001 and 100 GEN'); return }
    const opponent = mode === 'public' ? ZERO : f.opponent.trim()
    const h = await write(mode === 'public' ? 'Open public challenge' : 'Open case', 'open_case', [opponent, f.title, f.claim, f.evidence, BigInt(f.window)], stake)
    if (h) done()
  }
  return (
    <main className="panel">
      <h2>⚖️ Open a case</h2>
      <p className="muted">You stake first. Your opponent must match the exact same stake to accept — symmetric, Robin Hood style. If nobody accepts before the deadline, you reclaim your stake.</p>
      {!account && <button className="primary wide" onClick={connect}>Connect wallet first</button>}
      <div className="filters" role="tablist" aria-label="Opponent mode">
        <button className={mode === 'named' ? 'active' : ''} onClick={() => setMode('named')}>🎯 Named opponent</button>
        <button className={mode === 'public' ? 'active' : ''} onClick={() => setMode('public')}>🌐 Public challenge</button>
      </div>
      {mode === 'public'
        ? <p className="muted">🌐 No address needed: your challenge appears in the public list and the <b>first wallet to match your stake becomes Party B</b> — share the case link after opening. Honest note: your claim and evidence are public before B stakes, so a challenger argues with full knowledge of your hand. You cannot accept your own challenge.</p>
        : <label>Opponent address (Party B)<input value={f.opponent} onChange={e => set('opponent', e.target.value)} placeholder="0x…" autoComplete="off" /></label>}
      <label>Title <span>{f.title.length}/120</span><input value={f.title} maxLength={120} onChange={e => set('title', e.target.value)} placeholder="Who paid for the tavern round?" /></label>
      <label>Your claim <span>{f.claim.length}/1000</span><textarea value={f.claim} maxLength={1000} rows={3} onChange={e => set('claim', e.target.value)} placeholder="State what happened and what you are owed." /></label>
      <label>Your evidence <span>{f.evidence.length}/2000 · public on-chain</span><textarea value={f.evidence} maxLength={2000} rows={4} onChange={e => set('evidence', e.target.value)} placeholder="Receipts, timestamps, witnesses — text only, no private data." /></label>
      <div className="row">
        <label>Stake (GEN)<input value={f.stake} inputMode="decimal" onChange={e => set('stake', e.target.value)} /></label>
        <label>Response window<select value={f.window} onChange={e => set('window', e.target.value)}><option value="3600">1 hour</option><option value="21600">6 hours</option><option value="86400">1 day</option><option value="259200">3 days</option><option value="604800">7 days</option></select></label>
      </div>
      <button className="primary wide" disabled={!!busy || !f.title || !f.claim || !f.evidence} onClick={submit}>{busy || (mode === 'public' ? '🌐 Stake & open public challenge' : 'Stake & open case')}</button>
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
        <p className="caseNo">Case #{c.case_id}{c.is_public ? ' · 🌐 Public challenge' : ''} · {publicOpen ? '🌐 Waiting for a challenger' : statusLabel[c.status] || c.status} · {timeLeft(c.deadline)}</p>
        <h2>{c.title}</h2>
        <p className="muted">🪙 {fmtGen(c.stake)} GEN staked by each side · pot {fmtGen(BigInt(c.stake) * 2n)} GEN · no fee</p>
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
            <h3>⚖️ Verdict: {c.verdict === 'SPLIT' ? 'SPLIT — stakes refunded' : `Party ${c.verdict} wins the pot`}</h3>
            <p>Judge confidence {c.confidence}%</p><p>“{c.reasoning}”</p>
            <p className="muted">Payout status: {c.payout_status === 'PAYOUT_DISPATCHED' ? 'dispatched — lands after finalization (check the explorer)' : c.payout_status || '—'}</p>
          </div>
        )}
        {c.status === 'REFUNDED' && <div className="verdict"><h3>↩️ Refunded</h3><p>Party B never accepted, so Party A reclaimed the stake. Payout dispatched — lands after finalization.</p></div>}

        {!account && (c.status === 'OPEN' || c.status === 'READY') && <button className="primary wide" onClick={connect}>Connect wallet to act</button>}

        {canAccept && !expired && (
          <div className="actionBox"><h3>{publicOpen ? '🌐 Accept the public challenge' : 'Accept & match the stake'}</h3>
            {publicOpen && <p className="muted">First to accept becomes Party B. Stake must match exactly; if someone beat you to the seat, your transaction reverts and your GEN is not escrowed.</p>}
            <label>Your counter-claim <span>{claim.length}/1000</span><textarea rows={3} maxLength={1000} value={claim} onChange={e => setClaim(e.target.value)} /></label>
            <label>Your evidence <span>{evidence.length}/2000 · public</span><textarea rows={4} maxLength={2000} value={evidence} onChange={e => setEvidence(e.target.value)} /></label>
            <button className="primary wide" disabled={!!busy || !claim || !evidence} onClick={() => write('Accept case', 'accept_case', [BigInt(c.case_id), claim, evidence], BigInt(c.stake))}>{busy || `Stake ${fmtGen(c.stake)} GEN & accept`}</button>
          </div>
        )}
        {c.status === 'OPEN' && !expired && account && !canAccept && (publicOpen
          ? <p className="muted">🌐 Your public challenge is live — share the case link above; the first wallet to match your stake becomes Party B. You cannot accept your own challenge.</p>
          : <p className="muted">⏳ Waiting for Party B ({short(c.party_b)}) to accept — only the named opponent can accept. Send them the case link above 📨</p>)}
        {c.status === 'OPEN' && expired && <button className="primary wide" disabled={!!busy} onClick={() => write('Reclaim stake', 'reclaim_timeout', [BigInt(c.case_id)])}>{busy || 'Deadline passed — reclaim stake to Party A'}</button>}
        {c.status === 'READY' && (
          <div className="actionBox"><h3>Both sides have staked</h3>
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

function How() {
  return (
    <main className="panel how">
      <h2>🍻 How Tavern Judge works</h2>
      <ol>
        <li><b>Open</b> — Party A stakes GEN, writes a claim + evidence, and either names Party B or opens a 🌐 <b>public challenge</b> with no address needed.</li>
        <li><b>Accept</b> — Party B (the named opponent, or the first wallet to take a public challenge) stakes <i>exactly the same</i> and answers with a counter-claim. Symmetric stakes, no rich-side advantage. A public challenger sees A's evidence before staking, so they argue with full knowledge — choose the mode knowingly.</li>
        <li><b>Judge</b> — anyone calls settle. GenLayer validators each run the AI judge prompt independently; consensus is on the verdict enum only: <b>A</b>, <b>B</b>, or <b>SPLIT</b>.</li>
        <li><b>Payout</b> — winner takes both stakes, SPLIT refunds each side. No platform fee, and there is no admin who can touch the escrow — not even the deployer.</li>
        <li><b>Timeout</b> — if nobody accepts before the deadline, A reclaims the stake.</li>
      </ol>
      <h3>Honest limits</h3>
      <ul>
        <li>StudioNet testnet: GEN has no real value. This is not a court or legal arbitration.</li>
        <li>Evidence is public on-chain text. The judge treats it as untrusted data (prompt-injection resistant, never proven impossible).</li>
        <li>“Payout dispatched” means the transfer was emitted; it lands after finalization.</li>
        <li>Need test GEN? Tap “💧 Get 10 test GEN” at the top — it calls the same StudioNet faucet RPC as the Studio 💧 button. Testnet GEN only, no real monetary value.</li>
      </ul>
    </main>
  )
}
