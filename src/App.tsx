import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Bell, Check, ChevronDown, Gift, Globe,
  Heart, LockKeyhole, LogIn, LogOut, Mail, MessageCircle, Plus, Search,
  Settings2, ShieldCheck, Sparkles, Star, TreePine, X,
} from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { authRedirectUrl, isPasswordRecoveryRedirect, isSupabaseConfigured, supabase } from './lib/supabase'
import type { PrivateResolution, PrivateWish, PublicResolutionStar, PublicWish, TreeSettings, WishReply } from './lib/supabase'

type View = 'home' | 'tree' | 'newyear' | 'admin'
type Toast = { text: string; kind: 'success' | 'error' }
type ResolutionArrivalInfo = { resolution: string; x: number; y: number }

const ADMIN_EMAIL = 'adeepmohanty69@gmail.com'

const sampleWishes: PublicWish[] = [
  { id: 'sample-1', display_name: 'Maya', wish: 'A slow morning, a warm cup of chai, and everyone I love around the table.', created_at: '2026-12-24T17:15:00Z', has_admin_reply: true },
  { id: 'sample-2', display_name: 'Anonymous', wish: 'For my family to stay healthy, happy, and close this year.', created_at: '2026-12-24T14:00:00Z', has_admin_reply: false },
  { id: 'sample-3', display_name: 'Rohan', wish: 'More little adventures with my favourite people.', created_at: '2026-12-23T09:30:00Z', has_admin_reply: false },
  { id: 'sample-4', display_name: 'Sana', wish: 'A little more kindness in every corner of the world.', created_at: '2026-12-22T18:45:00Z', has_admin_reply: true },
]

const sampleResolutionStars: PublicResolutionStar[] = Array.from({ length: 68 }, (_, index) => {
  const radical = (value: number, base: number) => {
    let result = 0
    let fraction = 1 / base
    while (value > 0) {
      result += (value % base) * fraction
      value = Math.floor(value / base)
      fraction /= base
    }
    return result
  }
  return {
    x: radical(index + 1, 2) * 96 + 2,
    y: radical(index + 1, 3) * 78 + 5,
    size: 1.2 + ((index * 17) % 38) / 10,
    brightness: .42 + ((index * 23) % 55) / 100,
    shimmer: radical(index + 1, 5),
  }
})

const ornamentSpots = [
  { x: 50, y: 25 }, { x: 38, y: 39 }, { x: 62, y: 39 }, { x: 27, y: 53 },
  { x: 48, y: 52 }, { x: 72, y: 54 }, { x: 36, y: 67 }, { x: 61, y: 69 },
  { x: 20, y: 72 }, { x: 80, y: 75 }, { x: 47, y: 82 }, { x: 68, y: 87 },
]

function getOrnamentSpot(index: number) {
  if (index < ornamentSpots.length) return ornamentSpots[index]
  const radicalInverse = (value: number, base: number) => {
    let result = 0
    let fraction = 1 / base
    let remaining = value
    while (remaining > 0) {
      result += (remaining % base) * fraction
      remaining = Math.floor(remaining / base)
      fraction /= base
    }
    return result
  }
  const extraIndex = index - ornamentSpots.length + 1
  const y = 18 + radicalInverse(extraIndex, 3) * 70
  const spread = Math.max(9, Math.min(37, 5 + y * .38))
  const x = 50 - spread + radicalInverse(extraIndex, 2) * spread * 2
  return { x, y }
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(value))
}

async function ensureGuestSession(): Promise<Session> {
  if (!supabase) throw new Error('Supabase is not connected.')
  const { data: { session }, error: sessionError } = await supabase.auth.getSession()
  if (sessionError) throw sessionError
  if (session) return session

  const { data, error } = await supabase.auth.signInAnonymously()
  if (error) throw error
  if (!data.session) throw new Error('Supabase did not return a guest session.')
  return data.session
}

function App() {
  const [view, setView] = useState<View>('home')
  const [session, setSession] = useState<Session | null>(null)
  const [wishes, setWishes] = useState<PublicWish[]>(isSupabaseConfigured ? [] : sampleWishes)
  const [resolutionStars, setResolutionStars] = useState<PublicResolutionStar[]>(isSupabaseConfigured ? [] : sampleResolutionStars)
  const [supabaseConnectionStatus, setSupabaseConnectionStatus] = useState<'checking' | 'connected' | 'error' | 'not-configured'>(
    isSupabaseConfigured ? 'checking' : 'not-configured',
  )
  const [settings, setSettings] = useState<TreeSettings>({ accepting_wishes: true, visitor_replies_enabled: false, ornament_style: 'classic' })
  const [toast, setToast] = useState<Toast | null>(null)
  const [selectedWish, setSelectedWish] = useState<PublicWish | null>(null)
  const [modal, setModal] = useState<'wish' | 'admin-signin' | 'admin-reset-password' | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [delivery, setDelivery] = useState<string | null>(null)
  const [unread, setUnread] = useState(0)
  const reducedMotion = useReducedMotion()
  const toastTimeoutRef = useRef<number | null>(null)

  const notify = useCallback((text: string, kind: Toast['kind'] = 'success') => {
    if (toastTimeoutRef.current !== null) window.clearTimeout(toastTimeoutRef.current)
    setToast({ text, kind })
    toastTimeoutRef.current = window.setTimeout(() => {
      setToast(null)
      toastTimeoutRef.current = null
    }, 4200)
  }, [])

  const refreshWishes = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase.from('public_wishes').select('*').order('created_at', { ascending: false })
    if (error) {
      setSupabaseConnectionStatus('error')
      notify(`Could not load wishes: ${error.message}`, 'error')
      return
    }
    setSupabaseConnectionStatus('connected')
    setWishes(data ?? [])
  }, [notify])

  const refreshResolutionStars = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase.from('public_resolution_stars').select('x,y,size,brightness,shimmer')
    if (error) {
      notify(`Could not load the resolution constellation: ${error.message}`, 'error')
      return
    }
    setResolutionStars(data ?? [])
  }, [notify])

  useEffect(() => () => {
    if (toastTimeoutRef.current !== null) window.clearTimeout(toastTimeoutRef.current)
  }, [])

  const checkAdmin = useCallback(async (current: Session | null) => {
    if (!supabase || !current) {
      setIsAdmin(false)
      return
    }
    const { data, error } = await supabase.from('admin_users').select('user_id').eq('user_id', current.user.id).maybeSingle()
    if (error) {
      setIsAdmin(false)
      return
    }
    setIsAdmin(Boolean(data))
  }, [])

  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      void checkAdmin(data.session)
      if (isPasswordRecoveryRedirect) {
        setView('admin')
        setModal('admin-reset-password')
      }
    })
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession)
      if (event === 'PASSWORD_RECOVERY') {
        setView('admin')
        setModal('admin-reset-password')
      } else if (event === 'SIGNED_IN') {
        setModal((currentModal) => currentModal === 'admin-signin' ? null : currentModal)
      }
      window.setTimeout(() => void checkAdmin(nextSession), 0)
    })
    return () => listener.subscription.unsubscribe()
  }, [checkAdmin])

  useEffect(() => {
    if (!supabase) return
    void refreshWishes()
    const channel = supabase.channel('public-tree-wishes')
      .on('broadcast', { event: 'refresh' }, () => void refreshWishes())
      .subscribe()
    return () => { void supabase?.removeChannel(channel) }
  }, [refreshWishes])

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    void refreshResolutionStars()
    const channel = client.channel('public-resolution-constellation')
      .on('broadcast', { event: 'refresh' }, () => void refreshResolutionStars())
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [refreshResolutionStars])

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    const loadSettings = async () => {
      const { data, error } = await client.from('tree_settings').select('accepting_wishes,visitor_replies_enabled,ornament_style').eq('id', 1).maybeSingle()
      if (error) {
        notify(`Could not load tree settings: ${error.message}`, 'error')
        return
      }
      if (data) setSettings(data)
    }
    void loadSettings()
    const channel = client.channel('public-tree-settings')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tree_settings' }, () => void loadSettings())
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [notify])

  useEffect(() => {
    if (!supabase || !session) return
    const channel = supabase.channel(`private-replies-${session.user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'wish_replies', filter: `recipient_id=eq.${session.user.id}` }, () => {
        setUnread((value) => value + 1)
        notify('Adeep left a little note on your wish 💌')
      })
      .subscribe()
    return () => { void supabase?.removeChannel(channel) }
  }, [session, notify])

  const openTree = () => {
    setView('tree')
    if (isSupabaseConfigured) void refreshWishes()
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' })
  }

  const openAdmin = () => {
    setView('admin')
    if (!isAdmin) setModal('admin-signin')
  }

  const onHomeFromNewYear = () => setView('home')
  const visibleWishes = useMemo(() => wishes, [wishes])

  return (
    <main className={view === 'admin' ? 'app admin-app' : 'app'}>
      <AnimatePresence mode="wait" initial={false}>
      {view === 'home' && <Landing key="home" onEnter={openTree} onNewYear={() => setView('newyear')} onAdmin={openAdmin} connectionStatus={supabaseConnectionStatus} />}
      {view === 'tree' && (
        <TreePage
          key="tree"
          wishes={visibleWishes}
          settings={settings}
          session={session}
          isAdmin={isAdmin}
          zoom={zoom}
          setZoom={setZoom}
          unread={unread}
          onClearUnread={() => setUnread(0)}
          onNewYear={() => setView('newyear')}
          onHome={() => setView('home')}
          onAdd={() => {
            if (!settings.accepting_wishes) notify('The tree is taking a little rest from new wishes.', 'error')
            else setModal('wish')
          }}
          onSelect={setSelectedWish}
          onAdmin={openAdmin}
          onSignOut={async () => {
            const { error } = await supabase?.auth.signOut() ?? { error: null }
            if (error) notify(error.message, 'error')
            else notify('Signed out. See you soon!')
          }}
        />
      )}
      {view === 'newyear' && (
        <NewYearPage
          key="newyear"
          stars={resolutionStars}
          session={session}
          onBack={onHomeFromNewYear}
          onChristmas={() => setView('tree')}
          onRefreshStars={refreshResolutionStars}
          onNotify={notify}
        />
      )}
      {view === 'admin' && (
        <AdminPage
          key="admin"
          session={session}
          isAdmin={isAdmin}
          onBack={() => setView('tree')}
          onSignIn={() => setModal('admin-signin')}
          onNotify={notify}
          onRefresh={refreshWishes}
          onUpdateSettings={setSettings}
        />
      )}
      </AnimatePresence>
      <AnimatePresence>
        {modal === 'wish' && (
          <WishModal
            initialName={session?.user.email?.split('@')[0] || 'Guest'}
            onClose={() => setModal(null)}
            onSubmit={async (displayName, wish, anonymous) => {
              if (!supabase) return notify('Supabase is not connected yet. Add the project keys to .env.', 'error')
              let guestSession: Session
              try {
                guestSession = await ensureGuestSession()
              } catch (error) {
                const message = error instanceof Error ? error.message : 'Unknown error'
                return notify(`Could not start a guest session: ${message}. Enable Anonymous Sign-Ins in Supabase Auth.`, 'error')
              }
              const { error } = await supabase.from('wishes').insert({
                user_id: guestSession.user.id,
                display_name: displayName,
                wish,
                is_anonymous: anonymous,
              })
              if (error) return notify(`Your wish could not be sent: ${error.message}`, 'error')
              setModal(null)
              setDelivery(wish)
              window.setTimeout(() => setDelivery(null), reducedMotion ? 1000 : 6500)
              void refreshWishes()
            }}
          />
        )}
        {modal === 'admin-signin' && (
          <AdminSignInModal
            onClose={() => setModal(null)}
            onNotify={notify}
            onStartRecoveryCode={() => setModal('admin-reset-password')}
            onSuccess={() => {
              setModal(null)
              setView('admin')
            }}
          />
        )}
        {modal === 'admin-reset-password' && (
          <AdminResetPasswordModal
            session={session}
            onSessionChange={setSession}
            onClose={() => setModal(null)}
            onNotify={notify}
            onSuccess={() => {
              setModal(null)
              setView('admin')
              notify('Your admin password has been updated.')
            }}
          />
        )}
        {selectedWish && (
          <WishDetail
            wish={selectedWish}
            session={session}
            isAdmin={isAdmin}
            onClose={() => setSelectedWish(null)}
            onNotify={notify}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>{delivery && <SantaDelivery wish={delivery} reducedMotion={Boolean(reducedMotion)} />}</AnimatePresence>
      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} className={`toast ${toast.kind}`} role="status">
            {toast.kind === 'success' ? <Check size={17} /> : <X size={17} />} {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  )
}

function Landing({ onEnter, onNewYear, onAdmin, connectionStatus }: { onEnter: () => void; onNewYear: () => void; onAdmin: () => void; connectionStatus: 'checking' | 'connected' | 'error' | 'not-configured' }) {
  return (
    <motion.section className="landing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .32 }}>
      <Snow />
      <header className="landing-nav">
        <a className="brand" href="#" onClick={(event) => event.preventDefault()}><span className="brand-mark"><TreePine size={20} /></span> ADEEP'S <span className="brand-light">TREE</span></a>
        <div className="landing-nav-links"><button className="new-year-nav-link" onClick={onNewYear}><Sparkles size={14} /> 2027 Constellation</button><a className="nav-note" href="#story">A little Christmas corner <ArrowDown size={14} /></a><button className="nav-gear-button" onClick={onAdmin} aria-label="Admin access" title="Admin access"><Settings2 size={17} /></button></div>
      </header>
      <div className="landing-scene">
        <div className="hero-copy">
          <div className="eyebrow"><span /> THE MOST WONDERFUL TIME OF THE YEAR</div>
          <h1>Make this Christmas<br />a little more <em>magical.</em></h1>
          <p>One tree, a thousand little wishes, and all the people who make the season shine.</p>
          <button className="primary-button" onClick={onEnter}><span>🎄</span> Decor Adeep's Tree <ArrowRight size={17} /></button>
          <div className="hero-social-proof"><div className="avatar-stack"><i>M</i><i>R</i><i>S</i><i>+</i></div><span>Little wishes, big magic</span></div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="moon-glow" />
          <div className="tree-illustration landing-tree">
            <TreeGraphic />
          </div>
          <div className="hero-gifts"><GiftBox color="red" /><GiftBox color="gold" /><GiftBox color="green" /></div>
          <div className="floating-sparkle spark-a"><Sparkles size={16} /></div>
          <div className="floating-sparkle spark-b"><Star size={13} /></div>
        </div>
      </div>
      <section className="community-section" aria-labelledby="community-title">
        <motion.article
          className="community-card"
          initial={{ opacity: 0, y: 22 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: .25 }}
          transition={{ duration: .55, ease: 'easeOut' }}
        >
          <div className="community-card-glow" aria-hidden="true" />
          <div className="community-card-top">
            <span className="community-kicker"><i /> COMMUNITY SPOTLIGHT</span>
            <span className="community-rank">STAFF · 01</span>
          </div>
          <div className="community-content">
            <div className="community-emblem" aria-hidden="true">
              <span className="emblem-ring ring-outer" />
              <span className="emblem-ring ring-inner" />
              <span className="emblem-kanji">ア</span>
              <Sparkles className="emblem-sparkle" size={17} />
            </div>
            <div className="community-copy">
              <div className="community-role">A COMMUNITY FOR ANIME FANS</div>
              <h2 id="community-title">H!ANIME</h2>
              <div className="community-title-rule"><span /> HEAD ADMIN <span /></div>
              <p>Find your next favorite, share the hype, and meet fellow fans in the H!Anime community.</p>
            </div>
          </div>
          <div className="community-links">
            <a className="community-link website-link" href="https://hianime.fm/" target="_blank" rel="noopener noreferrer">
              <span className="community-link-icon"><Globe size={17} /></span>
              <span className="community-link-copy"><small>EXPLORE THE SITE</small><strong>Visit Website</strong></span>
              <ArrowUpRight className="community-link-arrow" size={16} aria-hidden="true" />
            </a>
            <a className="community-link discord-link" href="https://discord.gg/dxHsWV7yG" target="_blank" rel="noopener noreferrer">
              <span className="community-link-icon"><DiscordMark /></span>
              <span className="community-link-copy"><small>COME SAY HELLO</small><strong>Join Discord Server</strong></span>
              <ArrowUpRight className="community-link-arrow" size={16} aria-hidden="true" />
            </a>
          </div>
          <div className="community-card-footer"><span>H!ANIME COMMUNITY</span><span className="community-footer-dot">✦</span><span>WATCH · CONNECT · REPEAT</span></div>
        </motion.article>
      </section>
      <div className="landing-bottom" id="story">
        <div className="season-note"><span className="note-line" /> A place for every hope, every hello, every heart.</div>
        {connectionStatus === 'connected' && <div className="supabase-live-status" role="status"><span /> Supabase connected</div>}
        {connectionStatus === 'error' && <div className="supabase-live-status error" role="status"><span /> Supabase connection problem</div>}
        <Footer onAdmin={onAdmin} />
      </div>
    </motion.section>
  )
}

function DiscordMark() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
      <path d="M7.2 6.4a15 15 0 0 1 3-.9l.4.8a12 12 0 0 1 2.8 0l.4-.8a15 15 0 0 1 3 .9c1.9 2.8 2.5 5.5 2.2 8.2a12 12 0 0 1-3.7 1.9l-.8-1.3c.5-.2 1-.5 1.4-.8-2.7 1.2-5.7 1.2-8.4 0 .4.3.9.6 1.4.8l-.8 1.3a12 12 0 0 1-3.7-1.9c-.4-3 .2-5.7 2.8-8.2Z" fill="currentColor" />
      <circle cx="9.4" cy="11.4" r="1" fill="#17121f" />
      <circle cx="14.6" cy="11.4" r="1" fill="#17121f" />
    </svg>
  )
}

function TreePage({
  wishes, settings, session, isAdmin, zoom, setZoom, unread, onClearUnread, onNewYear, onHome, onAdd, onSelect, onAdmin, onSignOut,
}: {
  wishes: PublicWish[]; settings: TreeSettings; session: Session | null; isAdmin: boolean; zoom: number; setZoom: (v: number) => void; unread: number
  onClearUnread: () => void; onNewYear: () => void; onHome: () => void; onAdd: () => void; onSelect: (wish: PublicWish) => void; onAdmin: () => void; onSignOut: () => void
}) {
  return (
    <motion.section className={`tree-page tree-style-${settings.ornament_style}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .32 }}>
      <Snow />
      <header className="tree-nav">
        <button className="back-button" onClick={onHome}><ArrowLeft size={17} /> <span>Back to the beginning</span></button>
        <a className="brand" href="#" onClick={(e) => e.preventDefault()}><span className="brand-mark"><TreePine size={20} /></span> ADEEP'S <span className="brand-light">TREE</span></a>
        <div className="nav-actions">
          <button className="admin-link new-year-tree-link" onClick={onNewYear}><Sparkles size={14} /> 2027</button>
          {session && (
            <>
              <button className="icon-button notification-button" onClick={onClearUnread} aria-label="Notifications" title={unread ? `${unread} new replies` : 'Notifications'}><Bell size={17} />{unread > 0 && <span className="notification-dot" />}</button>
              {isAdmin && <button className="icon-button" onClick={onSignOut} title="Sign out"><LogOut size={17} /></button>}
            </>
          )}
          <button className={`nav-gear-button ${isAdmin ? 'admin-gear-button' : ''}`} onClick={onAdmin} aria-label={isAdmin ? 'Open admin dashboard' : 'Admin access'} title={isAdmin ? 'Admin dashboard' : 'Admin access'}><Settings2 size={17} /></button>
        </div>
      </header>
      <div className="tree-heading">
        <div className="eyebrow centered-eyebrow"><span /> A GATHERING PLACE FOR GOOD THINGS <span /></div>
        <h1>Our little corner<br /><em>of Christmas.</em></h1>
        <p>Every ornament holds a wish from someone like you.<br className="desktop-break" /> Add yours to make this tree a little brighter.</p>
        {!isSupabaseConfigured && <div className="setup-notice"><LockKeyhole size={15} /> Preview mode · connect Supabase to share real wishes securely</div>}
      </div>
      <div className="tree-stage">
        <div className="tree-orbit orbit-one" /><div className="tree-orbit orbit-two" />
        <div className="tree-zoom-controls">
          <button aria-label="Zoom out" onClick={() => setZoom(Math.max(.84, Number((zoom - .08).toFixed(2))))}>−</button>
          <span>{Math.round(zoom * 100)}%</span>
          <button aria-label="Zoom in" onClick={() => setZoom(Math.min(1.24, Number((zoom + .08).toFixed(2))))}>+</button>
        </div>
        <motion.div className="tree-art-wrap" animate={{ scale: zoom }} transition={{ type: 'spring', stiffness: 150, damping: 22 }}>
          <TreeGraphic />
          <div className="tree-decorations">
            {wishes.map((wish, index) => {
              const spot = getOrnamentSpot(index)
              return (
                <button
                  className={`wish-ornament ornament-${index % 5} ${wishes.length > 30 ? 'compact-ornament' : ''}`}
                  key={wish.id}
                  style={{ left: `${spot.x}%`, top: `${spot.y}%`, animationDelay: `${index * 0.19}s` }}
                  onClick={() => onSelect(wish)}
                  aria-label={`Wish from ${wish.display_name}: ${wish.wish}`}
                >
                  <span className="ornament-string" />
                  <span className="ornament-ball"><span className="ornament-glint" />{wish.has_admin_reply && <i className="reply-pip"><Mail size={9} /></i>}</span>
                </button>
              )
            })}
          </div>
        </motion.div>
        <div className="tree-base" />
        <div className="gifts-row"><GiftBox color="red" /><GiftBox color="cream" /><GiftBox color="green" /><GiftBox color="gold" /></div>
        <div className="tree-caption"><span className="caption-star">✦</span> {wishes.length} little {wishes.length === 1 ? 'wish' : 'wishes'} glowing on the tree <span className="caption-star">✦</span></div>
      </div>
      <div className="tree-lower">
        <div className="tree-hint"><Sparkles size={15} /> Tap a glowing ornament to open its wish</div>
        <button className="add-wish-button" onClick={onAdd}><Plus size={19} /> <span>✨ Add Your Wish</span></button>
        <Footer onAdmin={onAdmin} />
      </div>
    </motion.section>
  )
}

function NewYearPage({
  stars, session, onBack, onChristmas, onRefreshStars, onNotify,
}: {
  stars: PublicResolutionStar[]
  session: Session | null
  onBack: () => void
  onChristmas: () => void
  onRefreshStars: () => Promise<void>
  onNotify: (text: string, kind?: Toast['kind']) => void
}) {
  const reducedMotion = Boolean(useReducedMotion())
  const [showSubmit, setShowSubmit] = useState(false)
  const [arrival, setArrival] = useState<ResolutionArrivalInfo | null>(null)
  const [fireworksPulse, setFireworksPulse] = useState(0)
  const [showMine, setShowMine] = useState(false)
  const submitResolution = async (resolution: string) => {
    if (!supabase) return onNotify('Supabase is not connected yet. Add the project keys to .env.', 'error')
    let guestSession: Session
    try {
      guestSession = await ensureGuestSession()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error'
      return onNotify(`Could not start a guest session: ${message}. Enable Anonymous Sign-Ins in Supabase Auth.`, 'error')
    }
    const { data: star, error } = await supabase.from('resolutions')
      .insert({ user_id: guestSession.user.id, resolution })
      .select('star_x,star_y')
      .single()
    if (error) {
      onNotify(`Your resolution could not be saved: ${error.message}`, 'error')
      return
    }
    setShowSubmit(false)
    setArrival({ resolution, x: star.star_x, y: star.star_y })
    setFireworksPulse((pulse) => pulse + 1)
    await onRefreshStars()
    window.setTimeout(() => setArrival(null), reducedMotion ? 1800 : 6800)
  }
  return (
    <motion.section className="newyear-page" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .45 }}>
      <NewYearStarfield stars={stars} reducedMotion={reducedMotion} fireworksPulse={fireworksPulse} />
      <div className="newyear-nebula nebula-left" /><div className="newyear-nebula nebula-right" />
      <header className="newyear-nav">
        <button className="back-button" onClick={onBack}><ArrowLeft size={16} /><span>Back to the welcome page</span></button>
        <a className="newyear-brand" href="#" onClick={(event) => event.preventDefault()}><span>✦</span> A NEW BEGINNING</a>
        <button className="newyear-christmas-link" onClick={onChristmas}><TreePine size={15} /> Christmas tree</button>
      </header>
      <div className="newyear-hero">
        <div className="newyear-eyebrow"><span /> THE YEAR OF BECOMING <span /></div>
        <div className="newyear-date">TWENTY TWENTY <b>SEVEN</b></div>
        <h1>HAPPY NEW YEAR<br /><em>2027</em></h1>
        <div className="newyear-divider"><span /> ✦ <span /></div>
        <p className="newyear-tagline">One wish. One star. One new beginning.</p>
        <p className="newyear-description">A quiet promise to yourself, set among a thousand lights.<br />Your words stay yours. Only your star joins the sky.</p>
        <button className="resolution-cta" onClick={() => setShowSubmit(true)}>
          <Sparkles size={16} /> Plant your resolution star <ArrowRight size={16} />
        </button>
        <div className="star-count"><span className="star-count-symbol">✦</span><strong>{stars.length.toLocaleString()}</strong> {stars.length === 1 ? 'resolution star' : 'resolution stars'} in the constellation</div>
        {!isSupabaseConfigured && <div className="newyear-preview-note"><LockKeyhole size={12} /> Preview sky · connect Supabase to save permanent resolution stars</div>}
      </div>
      <div className="newyear-foot">
        <span>YOUR RESOLUTION IS NEVER SHOWN IN THE SKY</span>
        {session
          ? <button onClick={() => setShowMine((visible) => !visible)}><LockKeyhole size={13} /> {showMine ? 'Hide my resolutions' : 'My private resolutions'}</button>
          : <span className="private-resolution-note"><LockKeyhole size={13} /> Plant a star to revisit your resolutions on this device</span>}
      </div>
      {showMine && session && <MyResolutions userId={session.user.id} onNotify={onNotify} />}
      {showSubmit && <ResolutionModal onClose={() => setShowSubmit(false)} onSubmit={submitResolution} />}
      <AnimatePresence>{arrival && <ResolutionArrival resolution={arrival} reducedMotion={reducedMotion} />}</AnimatePresence>
    </motion.section>
  )
}

function NewYearStarfield({ stars, reducedMotion, fireworksPulse }: { stars: PublicResolutionStar[]; reducedMotion: boolean; fireworksPulse: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pulseRef = useRef(fireworksPulse)
  const revealTimes = useRef(new Map<string, number>())
  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const ctx = context
    let width = 0
    let height = 0
    let frame = 0
    let animationId = 0
    let lastFirework = 0
    let nextFirework = 900
    const fireworks: Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string }> = []
    let shootingStar: { x: number; y: number; vx: number; vy: number; life: number } | null = null
    let nextShootingStar = 3
    const starPoints = stars.map((star) => {
      const x = Math.max(0, Math.min(1, star.x / 100))
      const y = Math.max(0, Math.min(1, star.y / 100))
      const key = `${x.toFixed(6)}:${y.toFixed(6)}`
      const bornAt = revealTimes.current.get(key) ?? performance.now()
      revealTimes.current.set(key, bornAt)
      return {
        x,
        y,
        size: Math.max(.8, Math.min(6, star.size)),
        brightness: Math.max(.2, Math.min(1, star.brightness)),
        shimmer: star.shimmer,
        bornAt,
      }
    })
    const starSprites = new Map<string, HTMLCanvasElement>()
    const getStarSprite = (size: number, brightness: number) => {
      const sizeBucket = Math.round(size * 2) / 2
      const brightnessBucket = Math.round(brightness * 4) / 4
      const key = `${sizeBucket}:${brightnessBucket}`
      const cached = starSprites.get(key)
      if (cached) return cached
      const sprite = document.createElement('canvas')
      sprite.width = 128
      sprite.height = 128
      const spriteContext = sprite.getContext('2d')
      if (!spriteContext) return sprite
      const radius = sizeBucket * (.72 + brightnessBucket * .37)
      const center = 64
      const glow = spriteContext.createRadialGradient(center, center, 0, center, center, radius * 8)
      glow.addColorStop(0, `rgba(255, 231, 173, ${brightnessBucket * .56})`)
      glow.addColorStop(.14, `rgba(239, 191, 104, ${brightnessBucket * .23})`)
      glow.addColorStop(1, 'rgba(224, 172, 82, 0)')
      spriteContext.fillStyle = glow
      spriteContext.beginPath()
      spriteContext.arc(center, center, radius * 8, 0, Math.PI * 2)
      spriteContext.fill()
      spriteContext.fillStyle = `rgba(255, ${Math.floor(223 + brightnessBucket * 26)}, ${Math.floor(168 + brightnessBucket * 66)}, ${Math.min(1, brightnessBucket + .12)})`
      spriteContext.beginPath()
      spriteContext.arc(center, center, Math.max(.65, radius), 0, Math.PI * 2)
      spriteContext.fill()
      if (radius > 2.6) {
        const ray = radius * 2.6
        spriteContext.globalAlpha = brightnessBucket * .5
        spriteContext.strokeStyle = '#fff0c2'
        spriteContext.lineWidth = .65
        spriteContext.beginPath()
        spriteContext.moveTo(center - ray, center); spriteContext.lineTo(center + ray, center)
        spriteContext.moveTo(center, center - ray); spriteContext.lineTo(center, center + ray)
        spriteContext.stroke()
      }
      starSprites.set(key, sprite)
      return sprite
    }
    const preparedStars = starPoints.map((star) => {
      const sprite = getStarSprite(star.size, star.brightness)
      const radius = Math.max(.8, Math.min(6, Math.round(star.size * 2) / 2)) * (.72 + Math.round(star.brightness * 4) / 4 * .37)
      return { ...star, sprite, spriteSize: radius * 16 }
    })
    let connections: Array<[number, number, number, number]> = []
    const burst = (x: number, y: number, count = 36) => {
      const hue = 36 + Math.random() * 18
      for (let index = 0; index < count; index += 1) {
        const angle = Math.random() * Math.PI * 2
        const speed = 28 + Math.random() * 110
        fireworks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .65 + Math.random() * .75, color: `hsl(${hue}, 84%, ${70 + Math.random() * 20}%)` })
      }
    }
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const cellSize = Math.max(80, width * .09)
      const cells = new Map<string, number[]>()
      starPoints.forEach((star, index) => {
        const key = `${Math.floor(star.x * width / cellSize)}:${Math.floor(star.y * height / cellSize)}`
        const list = cells.get(key) ?? []
        list.push(index)
        cells.set(key, list)
      })
      connections = []
      const connectedEdges = new Set<string>()
      const maxDistance = Math.min(130, width * .105)
      starPoints.forEach((star, index) => {
        const cx = Math.floor(star.x * width / cellSize)
        const cy = Math.floor(star.y * height / cellSize)
        let nearestIndex = -1
        let nearestDistance = maxDistance
        for (let ox = -1; ox <= 1; ox += 1) {
          for (let oy = -1; oy <= 1; oy += 1) {
            for (const candidate of cells.get(`${cx + ox}:${cy + oy}`) ?? []) {
              if (candidate === index) continue
              const edgeKey = `${Math.min(index, candidate)}:${Math.max(index, candidate)}`
              if (connectedEdges.has(edgeKey)) continue
              const other = starPoints[candidate]
              const dx = (star.x - other.x) * width
              const dy = (star.y - other.y) * height
              const distance = Math.sqrt(dx * dx + dy * dy)
              if (distance < nearestDistance) {
                nearestDistance = distance
                nearestIndex = candidate
              }
            }
          }
        }
        if (nearestIndex >= 0) {
          const other = starPoints[nearestIndex]
          connectedEdges.add(`${Math.min(index, nearestIndex)}:${Math.max(index, nearestIndex)}`)
          connections.push([star.x * width, star.y * height, other.x * width, other.y * height])
        }
      })
      if (reducedMotion) draw(0)
    }
    const draw = (timestamp: number) => {
      const elapsed = frame === 0 ? 0 : Math.min(.05, (timestamp - frame) / 1000)
      frame = timestamp
      ctx.clearRect(0, 0, width, height)
      for (let index = 0; index < connections.length; index += 1) {
        const line = connections[index]
        ctx.beginPath()
        ctx.moveTo(line[0], line[1])
        ctx.lineTo(line[2], line[3])
        ctx.strokeStyle = 'rgba(230, 196, 128, 0.075)'
        ctx.lineWidth = .55
        ctx.stroke()
      }
      preparedStars.forEach((star, index) => {
        const x = star.x * width
        const y = star.y * height
        const reveal = reducedMotion ? 1 : Math.min(1, Math.max(0, (timestamp - star.bornAt) / 850))
        const shimmer = reducedMotion ? 1 : .72 + .28 * Math.sin(timestamp * .0008 + star.shimmer * 19 + index * .3)
        const spriteSize = star.spriteSize * (.2 + .8 * reveal)
        ctx.globalAlpha = shimmer * reveal
        ctx.drawImage(star.sprite, x - spriteSize / 2, y - spriteSize / 2, spriteSize, spriteSize)
        ctx.globalAlpha = 1
      })
      if (!reducedMotion) {
        if (timestamp - lastFirework > nextFirework) {
          burst(width * (.17 + Math.random() * .66), height * (.08 + Math.random() * .39), 22 + Math.floor(Math.random() * 21))
          lastFirework = timestamp
          nextFirework = 2000 + Math.random() * 3200
        }
        if (!shootingStar && timestamp / 1000 > nextShootingStar) {
          shootingStar = { x: width * (.12 + Math.random() * .75), y: height * (.08 + Math.random() * .38), vx: 230 + Math.random() * 180, vy: 100 + Math.random() * 100, life: 1 }
          nextShootingStar = timestamp / 1000 + 5 + Math.random() * 8
        }
        if (shootingStar) {
          shootingStar.x += shootingStar.vx * elapsed
          shootingStar.y += shootingStar.vy * elapsed
          shootingStar.life -= elapsed * .5
          const tail = ctx.createLinearGradient(shootingStar.x - 100, shootingStar.y - 43, shootingStar.x, shootingStar.y)
          tail.addColorStop(0, 'rgba(255, 219, 152, 0)')
          tail.addColorStop(1, `rgba(255, 224, 163, ${Math.max(0, shootingStar.life)})`)
          ctx.strokeStyle = tail
          ctx.lineWidth = 2
          ctx.beginPath(); ctx.moveTo(shootingStar.x - 100, shootingStar.y - 43); ctx.lineTo(shootingStar.x, shootingStar.y); ctx.stroke()
          if (shootingStar.life <= 0) shootingStar = null
        }
        for (let index = fireworks.length - 1; index >= 0; index -= 1) {
          const particle = fireworks[index]
          particle.x += particle.vx * elapsed
          particle.y += particle.vy * elapsed
          particle.vy += 30 * elapsed
          particle.life -= elapsed
          if (particle.life <= 0) { fireworks.splice(index, 1); continue }
          ctx.globalAlpha = Math.min(1, particle.life * 1.8)
          ctx.fillStyle = particle.color
          ctx.shadowColor = particle.color
          ctx.shadowBlur = 7
          ctx.beginPath(); ctx.arc(particle.x, particle.y, 1.1 + particle.life * 1.2, 0, Math.PI * 2); ctx.fill()
          ctx.shadowBlur = 0
        }
        ctx.globalAlpha = 1
        animationId = window.requestAnimationFrame(draw)
      }
    }
    resize()
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(document.documentElement)
    if (pulseRef.current !== fireworksPulse) {
      burst(width * .29, height * .32, 54)
      burst(width * .72, height * .26, 54)
    }
    pulseRef.current = fireworksPulse
    if (!reducedMotion) animationId = window.requestAnimationFrame(draw)
    return () => {
      window.cancelAnimationFrame(animationId)
      resizeObserver.disconnect()
    }
  }, [stars, reducedMotion, fireworksPulse])
  return <canvas ref={canvasRef} className="newyear-star-canvas" aria-hidden="true" />
}

function ResolutionModal({ onClose, onSubmit }: { onClose: () => void; onSubmit: (resolution: string) => Promise<void> }) {
  const [resolution, setResolution] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const value = resolution.trim()
    if (value.length < 5) { setError('Write at least 5 characters for your resolution.'); return }
    setBusy(true)
    setError('')
    await onSubmit(value)
    setBusy(false)
  }
  return <Modal onClose={onClose}>
    <div className="resolution-modal-symbol">✦</div>
    <div className="modal-eyebrow">A PROMISE TO YOURSELF</div>
    <h2>Plant a <em>new beginning.</em></h2>
    <p className="modal-intro">Your resolution stays private. Only a star, never your words or name, joins the night sky.</p>
    <form className="wish-form" onSubmit={(event) => void submit(event)}>
      <label>Your 2027 resolution<textarea value={resolution} onChange={(event) => setResolution(event.target.value)} rows={4} maxLength={500} placeholder="What would you like to make space for this year?" required /><span className="char-count">{resolution.length}/500</span></label>
      {error && <div className="form-error">{error}</div>}
      <button className="submit-wish" disabled={busy || resolution.trim().length < 5}>{busy ? 'Setting your star in motion...' : <>Set it among the stars <Sparkles size={15} /></>}</button>
    </form>
    <div className="modal-privacy"><LockKeyhole size={12} /> Your resolution is visible only to you and Adeep</div>
  </Modal>
}

function MyResolutions({ userId, onNotify }: { userId: string; onNotify: (text: string, kind?: Toast['kind']) => void }) {
  const [items, setItems] = useState<PrivateResolution[]>([])
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    const load = async () => {
      if (!supabase) { setLoading(false); return }
      const { data, error } = await supabase.from('resolutions').select('id,user_id,resolution,created_at').eq('user_id', userId).order('created_at', { ascending: false })
      if (error) onNotify(`Could not load your private resolutions: ${error.message}`, 'error')
      if (active) {
        setItems(data ?? [])
        setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [userId, onNotify])
  return (
    <section className="my-resolutions">
      <div className="my-resolutions-heading"><LockKeyhole size={15} /><div><strong>Your private resolutions</strong><span>Only you can read these words.</span></div></div>
      {loading ? <p className="my-resolutions-empty">Opening your private constellation...</p> : items.length === 0 ? <p className="my-resolutions-empty">Your first promise is waiting among the stars.</p> : items.map((item) => <article className="my-resolution-card" key={item.id}><span>✦</span><div><p>{item.resolution}</p><time>{formatDate(item.created_at)}</time></div></article>)}
    </section>
  )
}

function ResolutionArrival({ resolution, reducedMotion }: { resolution: ResolutionArrivalInfo; reducedMotion: boolean }) {
  const horizontalAnchor = resolution.x < 14 ? '0% -50%' : resolution.x > 86 ? '-100% -50%' : '-50% -50%'
  return <motion.div className="resolution-arrival" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} aria-live="polite">
    {!reducedMotion && <motion.div className="resolution-flight-card" style={{ left: `max(16px, ${resolution.x}%)`, top: `max(10%, ${resolution.y}%)`, translate: horizontalAnchor }} initial={{ y: '35vh', x: '-16vw', rotate: -4, opacity: 0 }} animate={{ y: ['35vh', '0vh', '0vh'], x: ['-16vw', '0vw', '0vw'], rotate: [-4, 0, 0], opacity: [0, 1, 1, 0], scale: [1, 1, .94, .08] }} transition={{ duration: 4.5, ease: 'easeInOut' }}><span>2027 · A PROMISE TO MYSELF</span><p>{resolution.resolution}</p><i>✦</i></motion.div>}
    <motion.div className="newyear-arrival-message" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reducedMotion ? 0 : 3.2 }}><span>✦</span><strong>HAPPY NEW YEAR 2027</strong><p>One wish. One star. One new beginning.</p></motion.div>
  </motion.div>
}

function TreeGraphic() {
  return (
    <svg className="tree-svg" viewBox="0 0 480 530" role="img" aria-label="A decorated Christmas tree">
      <defs>
        <linearGradient id="pine" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#285843" /><stop offset=".48" stopColor="#174432" /><stop offset="1" stopColor="#0d3025" /></linearGradient>
        <linearGradient id="pineDeep" x1="0" x2="1"><stop stopColor="#0d3428" /><stop offset="1" stopColor="#1f4d38" /></linearGradient>
        <radialGradient id="goldGlow"><stop stopColor="#fff5be" /><stop offset=".28" stopColor="#f1c96e" /><stop offset="1" stopColor="#b98132" /></radialGradient>
        <filter id="softGlow"><feGaussianBlur stdDeviation="3" result="blur" /><feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      <ellipse cx="240" cy="505" rx="120" ry="13" fill="#061a16" opacity=".56" />
      <path d="M225 419h30v74h-30z" fill="#765032" /><path d="M228 423h10v67h-10z" fill="#9a6d3d" opacity=".55" />
      <path d="M240 34 180 152h40L145 235h50L113 330h69L91 415h298l-91-85h69l-82-95h50l-75-83h40z" fill="url(#pine)" />
      <path d="m240 34-60 118 38 3-73 80 50 4-82 91h64l-66 78h149l-30-370z" fill="url(#pineDeep)" opacity=".7" />
      <path d="M240 54 220 153h15l-43 81h22l-59 94h34l-51 64h113V54z" fill="#4a7750" opacity=".13" />
      <path d="M204 170c21 20 52 15 71 33 18 17 2 32-19 35-31 4-54 8-65 27-9 16 15 25 36 23 37-3 72 3 82 22 11 22-18 29-52 31-42 2-82 10-85 30-3 18 34 28 73 27 26 0 46 3 54 10" fill="none" stroke="#c19352" strokeWidth="4" opacity=".78" />
      <path d="M202 169c21 20 52 15 71 33 18 17 2 32-19 35-31 4-54 8-65 27-9 16 15 25 36 23 37-3 72 3 82 22 11 22-18 29-52 31-42 2-82 10-85 30-3 18 34 28 73 27 26 0 46 3 54 10" fill="none" stroke="#e5c27b" strokeWidth="1.2" strokeDasharray="2 7" opacity=".8" />
      <path d="M240 14 245 28l15 1-12 9 4 14-12-8-12 8 4-14-12-9 15-1z" fill="#f3d37c" filter="url(#softGlow)" />
      <g fill="#e2bb6d" opacity=".8">
        <circle cx="185" cy="184" r="2" /><circle cx="290" cy="213" r="2.1" /><circle cx="158" cy="267" r="1.8" />
        <circle cx="323" cy="277" r="2" /><circle cx="140" cy="350" r="2" /><circle cx="347" cy="359" r="2" />
        <circle cx="208" cy="392" r="2" /><circle cx="274" cy="375" r="2" />
      </g>
      <g filter="url(#softGlow)">
        <circle cx="218" cy="129" r="4" fill="#f0c95e" /><circle cx="269" cy="165" r="4.4" fill="#d56054" />
        <circle cx="179" cy="224" r="4.2" fill="#eac366" /><circle cx="300" cy="247" r="4" fill="#e3e1bd" />
        <circle cx="217" cy="276" r="4.6" fill="#c74f48" /><circle cx="341" cy="317" r="4" fill="#efc966" />
        <circle cx="164" cy="323" r="4.2" fill="#ede5ca" /><circle cx="252" cy="356" r="4.5" fill="#d6594d" />
        <circle cx="314" cy="389" r="4" fill="#ecc96a" /><circle cx="196" cy="367" r="3.6" fill="#e5e2c7" />
      </g>
      <g fill="none" stroke="#f6dc94" strokeWidth="1.6" opacity=".7">
        <path d="M186 163v9m-4.5-4.5h9" /><path d="M319 335v10m-5-5h10" /><path d="M157 289v8m-4-4h8" />
      </g>
    </svg>
  )
}

function GiftBox({ color }: { color: 'red' | 'gold' | 'green' | 'cream' }) {
  return <div className={`gift-box gift-${color}`} aria-hidden="true"><i /><b /><span /></div>
}

function Snow() {
  const flakes = Array.from({ length: 28 }, (_, index) => ({
    left: `${(index * 37 + 9) % 100}%`,
    delay: `${(index % 9) * -1.7}s`,
    duration: `${12 + (index % 7) * 2}s`,
    size: `${2 + (index % 4)}px`,
    opacity: .25 + (index % 5) * .1,
  }))
  return <div className="snow-layer" aria-hidden="true">{flakes.map((flake, index) => <i key={index} style={{ left: flake.left, animationDelay: flake.delay, animationDuration: flake.duration, width: flake.size, height: flake.size, opacity: flake.opacity }} />)}</div>
}

function Footer({ onAdmin }: { onAdmin: () => void }) {
  return (
    <footer className="site-footer">
      <div className="footer-credit">Made with <Heart size={13} fill="currentColor" /> by Adeep</div>
      <div className="footer-links">
        <a href="https://instagram.com/azure_adeep.exe" target="_blank" rel="noreferrer">Instagram <span>@azure_adeep.exe</span></a>
        <a href="https://discord.com/users/imperial_monarch25" target="_blank" rel="noreferrer">Discord <span>@imperial_monarch25</span></a>
      </div>
      <button className="footer-admin" onClick={onAdmin} aria-label="Admin access"><LockKeyhole size={13} /></button>
    </footer>
  )
}

function WishModal({ initialName, onClose, onSubmit }: { initialName: string; onClose: () => void; onSubmit: (name: string, wish: string, anonymous: boolean) => Promise<void> }) {
  const [name, setName] = useState(initialName)
  const [wish, setWish] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (wish.trim().length < 8) return setError('Your wish needs a few more words (at least 8 characters).')
    if (!anonymous && name.trim().length < 2) return setError('Please add a name, or choose to post anonymously.')
    const identity = (name.trim() || initialName || 'Guest').slice(0, 50)
    if (identity.length < 2) return setError('Please use at least 2 characters for your private display name.')
    setSending(true)
    setError('')
    await onSubmit(identity, wish.trim(), anonymous)
    setSending(false)
  }
  return (
    <Modal onClose={onClose}>
      <div className="modal-top-icon"><span>✨</span></div>
      <div className="modal-eyebrow">A LITTLE MAGIC, FROM YOU</div>
      <h2>Add your <em>wish.</em></h2>
      <p className="modal-intro">Every wish deserves a place to glow.</p>
      <form className="wish-form" onSubmit={(event) => void submit(event)}>
        {!anonymous && <label>Your name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={50} placeholder="What should we call you?" autoFocus /></label>}
        <label>Your Christmas wish<textarea value={wish} onChange={(e) => setWish(e.target.value)} maxLength={280} rows={4} placeholder="A hope, a dream, a little something for the season..." required /><span className="char-count">{wish.length}/280</span></label>
        <label className="anonymous-toggle"><span className="toggle-copy"><strong>Post Anonymously</strong><small>Your name stays off the public tree.</small></span><input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} /><span className="toggle-track" /></label>
        {error && <div className="form-error">{error}</div>}
        <button className="submit-wish" disabled={sending || wish.trim().length < 8}>{sending ? 'Sending your wish...' : <>Send it to the tree <ArrowRight size={16} /></>}</button>
      </form>
      <div className="modal-privacy"><LockKeyhole size={12} /> {anonymous ? 'Your name is hidden on the tree; no email is collected' : 'Your display name is public; no email is collected'}</div>
    </Modal>
  )
}

function AdminSignInModal({ onClose, onNotify, onStartRecoveryCode, onSuccess }: { onClose: () => void; onNotify: (text: string, kind?: Toast['kind']) => void; onStartRecoveryCode: () => void; onSuccess: () => void }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [resetSent, setResetSent] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase) return onNotify('Supabase is not connected yet. Add the project keys to .env.', 'error')
    setBusy(true)
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: ADMIN_EMAIL, password })
      if (error || !data.user) {
        onNotify('Admin sign-in failed. Check the email and password, then try again.', 'error')
        return
      }

      const { data: marker, error: markerError } = await supabase
        .from('admin_users')
        .select('user_id')
        .eq('user_id', data.user.id)
        .maybeSingle()
      if (markerError) {
        await supabase.auth.signOut()
        onNotify(`Could not verify admin access: ${markerError.message}`, 'error')
        return
      }
      if (!marker) {
        await supabase.auth.signOut()
        onNotify('This account is not authorized for the admin dashboard.', 'error')
        return
      }
      onSuccess()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected sign-in error.'
      onNotify(`Admin sign-in could not be completed: ${message}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  const sendPasswordReset = async () => {
    if (!supabase) return onNotify('Supabase is not connected yet. Add the project keys to .env.', 'error')
    setBusy(true)
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(ADMIN_EMAIL, {
        redirectTo: authRedirectUrl,
      })
      if (error) {
        onNotify(`Could not request a recovery code: ${error.message}`, 'error')
        return
      }
      setResetSent(true)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected recovery request error.'
      onNotify(`Could not request a recovery code: ${message}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  return <Modal onClose={onClose}>
    <div className="modal-top-icon"><Settings2 size={23} /></div>
    <div className="modal-eyebrow">ADMIN ACCESS ONLY</div>
    <h2>Welcome <em>back, Adeep.</em></h2>
    <p className="modal-intro">Sign in to open your private dashboard.</p>
    <form className="wish-form" onSubmit={(event) => void submit(event)}>
      <label>Email address<input type="email" value={ADMIN_EMAIL} readOnly /></label>
      <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required autoFocus /></label>
      <button className="submit-wish" disabled={busy || !password}>{busy ? 'Signing in...' : <>Sign in securely <ArrowRight size={16} /></>}</button>
    </form>
    {resetSent
      ? <>
          <p className="password-reset-message">A recovery code was sent to <strong>{ADMIN_EMAIL}</strong>. Use the newest email, then enter its code here.</p>
          <button className="submit-wish" type="button" onClick={onStartRecoveryCode}>Enter recovery code <ArrowRight size={16} /></button>
        </>
      : <button className="modal-text-button" type="button" onClick={() => void sendPasswordReset()} disabled={busy}>Forgot your password?</button>}
    <div className="modal-privacy"><LockKeyhole size={12} /> Admin access is checked by Supabase before the dashboard opens</div>
  </Modal>
}

function AdminResetPasswordModal({ session, onSessionChange, onClose, onNotify, onSuccess }: { session: Session | null; onSessionChange: (session: Session | null) => void; onClose: () => void; onNotify: (text: string, kind?: Toast['kind']) => void; onSuccess: () => void }) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [recoveryCode, setRecoveryCode] = useState('')
  const [busy, setBusy] = useState(false)
  const isAdminAccount = session?.user.email?.toLowerCase() === ADMIN_EMAIL

  const verifyRecoveryCode = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase) return onNotify('Supabase is not connected yet. Add the project keys to .env.', 'error')

    const token = recoveryCode.trim()
    if (!/^\d{6,8}$/.test(token)) return onNotify('Enter the recovery code from the newest recovery email.', 'error')

    setBusy(true)
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: ADMIN_EMAIL,
        token,
        type: 'recovery',
      })
      if (error) {
        setRecoveryCode('')
        onNotify(`Could not verify the recovery code: ${error.message}`, 'error')
        return
      }
      if (!data.session || data.user?.email?.toLowerCase() !== ADMIN_EMAIL) {
        await supabase.auth.signOut()
        setRecoveryCode('')
        onNotify('The recovery code did not verify the admin account. Request a fresh code and use the newest email.', 'error')
        return
      }

      onSessionChange(data.session)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected recovery verification error.'
      onNotify(`Could not verify the recovery code: ${message}`, 'error')
    } finally {
      setBusy(false)
    }

  }

  const requestFreshCode = async () => {
    if (!supabase) return onNotify('Supabase is not connected yet. Add the project keys to .env.', 'error')
    setBusy(true)
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(ADMIN_EMAIL, {
        redirectTo: authRedirectUrl,
      })
      if (error) {
        onNotify(`Could not request a fresh recovery code: ${error.message}`, 'error')
        return
      }
      setRecoveryCode('')
      onNotify('A fresh recovery code was requested. Use only the newest email.')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected recovery request error.'
      onNotify(`Could not request a fresh recovery code: ${message}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase) return onNotify('Supabase is not connected yet. Add the project keys to .env.', 'error')
    if (!isAdminAccount) return onNotify('This password reset link is not for the admin account.', 'error')
    if (password !== confirmPassword) return onNotify('The passwords do not match.', 'error')

    setBusy(true)
    try {
      const { data, error } = await supabase.auth.updateUser({ password })
      if (error || !data.user) {
        onNotify(`Could not update the password: ${error?.message ?? 'No user was returned.'}`, 'error')
        return
      }

      const { data: marker, error: markerError } = await supabase
        .from('admin_users')
        .select('user_id')
        .eq('user_id', data.user.id)
        .maybeSingle()
      if (markerError) {
        await supabase.auth.signOut()
        onNotify(`Could not verify admin access: ${markerError.message}`, 'error')
        return
      }
      if (!marker) {
        await supabase.auth.signOut()
        onNotify('This account is not authorized for the admin dashboard.', 'error')
        return
      }
      onSuccess()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected password update error.'
      onNotify(`Could not update the password: ${message}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  return <Modal onClose={onClose}>
    <div className="modal-top-icon"><LockKeyhole size={23} /></div>
    <div className="modal-eyebrow">ADMIN PASSWORD RESET</div>
    <h2>Choose a new <em>password.</em></h2>
    {isAdminAccount ? <>
      <p className="modal-intro">Set a new password for {ADMIN_EMAIL}.</p>
      <form className="wish-form" onSubmit={(event) => void submit(event)}>
        <label>New password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} required autoFocus /></label>
        <label>Confirm new password<input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} required /></label>
        <button className="submit-wish" disabled={busy || password.length < 8 || !confirmPassword}>{busy ? 'Updating password...' : <>Update password <ArrowRight size={16} /></>}</button>
      </form>
    </> : <>
      <p className="modal-intro">Enter the code from the newest recovery email to verify the admin account.</p>
      <form className="wish-form" onSubmit={(event) => void verifyRecoveryCode(event)}>
        <label>Recovery code<input type="text" value={recoveryCode} onChange={(event) => setRecoveryCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}" minLength={6} maxLength={8} required autoFocus /></label>
        <button className="submit-wish" disabled={busy || !/^\d{6,8}$/.test(recoveryCode.trim())}>{busy ? 'Verifying code...' : <>Verify recovery code <ArrowRight size={16} /></>}</button>
      </form>
      <button className="modal-text-button" type="button" onClick={() => void requestFreshCode()} disabled={busy}>Request a fresh code</button>
    </>}
    <div className="modal-privacy"><LockKeyhole size={12} /> The dashboard remains protected by the admin allow-list</div>
  </Modal>
}

function WishDetail({ wish, session, isAdmin, onClose, onNotify }: { wish: PublicWish; session: Session | null; isAdmin: boolean; onClose: () => void; onNotify: (text: string, kind?: Toast['kind']) => void }) {
  const [replies, setReplies] = useState<WishReply[]>([])
  const [replyText, setReplyText] = useState('')
  const [isOwner, setIsOwner] = useState(false)
  const [privateDisplayName, setPrivateDisplayName] = useState<string | null>(null)
  const [visitorEnabled, setVisitorEnabled] = useState(false)
  const [loading, setLoading] = useState(Boolean(supabase))
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      if (!supabase || wish.id.startsWith('sample-')) {
        setLoading(false)
        return
      }
      const { data: ownData } = await supabase.from('wishes').select('display_name').eq('id', wish.id).maybeSingle()
      if (!active) return
      setIsOwner(Boolean(ownData))
      if (ownData?.display_name) setPrivateDisplayName(ownData.display_name)
      const { data, error } = await supabase.from('wish_replies').select('*').eq('wish_id', wish.id).order('created_at', { ascending: true })
      if (error) onNotify(`Could not load private replies: ${error.message}`, 'error')
      if (active) {
        setReplies(data ?? [])
        setLoading(false)
      }
      const { data: config } = await supabase.from('tree_settings').select('visitor_replies_enabled').eq('id', 1).maybeSingle()
      if (active && config) setVisitorEnabled(config.visitor_replies_enabled)
    }
    void load()
    return () => { active = false }
  }, [wish.id, onNotify])

  const sendReply = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase || !session) return onNotify('Sign in to reply to this wish.', 'error')
    setSaving(true)
    const { error } = await supabase.from('wish_replies').insert({ wish_id: wish.id, author_id: session.user.id, body: replyText.trim() })
    setSaving(false)
    if (error) return onNotify(`Reply could not be sent: ${error.message}`, 'error')
    setReplyText('')
    const { data } = await supabase.from('wish_replies').select('*').eq('wish_id', wish.id).order('created_at', { ascending: true })
    setReplies(data ?? [])
  }
  const canReply = isAdmin || (isOwner && visitorEnabled)
  return (
    <Modal onClose={onClose} wide>
      <div className="wish-detail-top"><span className="detail-ornament">✦</span><span className="detail-date">{formatDate(wish.created_at)}</span></div>
      <div className="modal-eyebrow">A WISH FOR THE SEASON</div>
      <h2 className="wish-author">{(isOwner || isAdmin) && privateDisplayName ? privateDisplayName : wish.display_name}<span>'s wish</span></h2>
      <blockquote>{wish.wish}</blockquote>
      {wish.has_admin_reply && <div className="replied-badge"><Mail size={14} /> Adeep replied 💌</div>}
      <div className="reply-section">
        <div className="reply-heading"><MessageCircle size={16} /><span>A little conversation</span></div>
        {!session && wish.has_admin_reply && <p className="reply-private-note"><LockKeyhole size={13} /> This private reply is only visible to the wish's author in their original browser session.</p>}
        {loading && <p className="reply-muted">Opening the little notes...</p>}
        {replies.map((reply) => <div className={`reply-card ${reply.author_id === session?.user.id ? 'own-reply' : ''}`} key={reply.id}><div>{reply.author_id === session?.user.id ? 'You' : 'Adeep'} <span>{formatDate(reply.created_at)}</span></div><p>{reply.body}</p></div>)}
        {!loading && replies.length === 0 && wish.has_admin_reply && !isOwner && !isAdmin && session && <p className="reply-private-note"><LockKeyhole size={13} /> Replies are just for Adeep and the person who made this wish.</p>}
        {canReply && (
          <form className="reply-form" onSubmit={(event) => void sendReply(event)}>
            <textarea value={replyText} onChange={(event) => setReplyText(event.target.value)} maxLength={1000} rows={2} placeholder={isAdmin ? 'Write a personal reply...' : 'Write a reply...'} required />
            <button disabled={saving || !replyText.trim()} aria-label="Send reply"><ArrowRight size={17} /></button>
          </form>
        )}
      </div>
      <div className="modal-privacy"><LockKeyhole size={12} /> Replies are private between the wish's author and Adeep</div>
    </Modal>
  )
}

function AdminPage({ session, isAdmin, onBack, onSignIn, onNotify, onRefresh, onUpdateSettings }: { session: Session | null; isAdmin: boolean; onBack: () => void; onSignIn: () => void; onNotify: (text: string, kind?: Toast['kind']) => void; onRefresh: () => Promise<void>; onUpdateSettings: (settings: TreeSettings) => void }) {
  const [dashboardTab, setDashboardTab] = useState<'wishes' | 'resolutions'>('wishes')
  const [privateWishes, setPrivateWishes] = useState<PrivateWish[]>([])
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [accepting, setAccepting] = useState(true)
  const [visitorReplies, setVisitorReplies] = useState(false)
  const [ornamentStyle, setOrnamentStyle] = useState<TreeSettings['ornament_style']>('classic')
  const [replyCounts, setReplyCounts] = useState(0)
  const [selected, setSelected] = useState<PrivateWish | null>(null)
  const loadAdminData = useCallback(async () => {
    if (!supabase || !isAdmin) return
    const [wishResult, replyResult, settingsResult] = await Promise.all([
      supabase.from('admin_wishes').select('*').order('created_at', { ascending: false }),
      supabase.from('wish_replies').select('id', { count: 'exact', head: true }),
      supabase.from('tree_settings').select('accepting_wishes,visitor_replies_enabled,ornament_style').eq('id', 1).maybeSingle(),
    ])
    if (wishResult.error) return onNotify(`Could not load admin wishes: ${wishResult.error.message}`, 'error')
    if (replyResult.error) onNotify(`Could not load reply totals: ${replyResult.error.message}`, 'error')
    if (settingsResult.error) onNotify(`Could not load tree settings: ${settingsResult.error.message}`, 'error')
    setPrivateWishes(wishResult.data ?? [])
    setReplyCounts(replyResult.count ?? 0)
    if (settingsResult.data) {
      setAccepting(settingsResult.data.accepting_wishes)
      setVisitorReplies(settingsResult.data.visitor_replies_enabled)
      setOrnamentStyle(settingsResult.data.ornament_style)
      onUpdateSettings(settingsResult.data)
    }
  }, [isAdmin, onNotify, onUpdateSettings])
  useEffect(() => { void loadAdminData() }, [loadAdminData])

  const filtered = privateWishes.filter((wish) => {
    const matchesSearch = `${wish.display_name} ${wish.wish}`.toLowerCase().includes(search.toLowerCase())
    return matchesSearch && (filter === 'all' || (filter === 'anonymous' && wish.is_anonymous) || (filter === 'public' && wish.is_public && !wish.is_moderated) || (filter === 'unanswered' && !wish.has_admin_reply))
  })
  const unanswered = privateWishes.filter((w) => !w.has_admin_reply).length
  const toggleAccepting = async () => {
    if (!supabase) return
    const next = !accepting
    const { error } = await supabase.from('tree_settings').update({ accepting_wishes: next }).eq('id', 1)
    if (error) return onNotify(`Could not update tree settings: ${error.message}`, 'error')
    setAccepting(next)
    onNotify(next ? 'The tree is welcoming wishes again.' : 'New wishes are paused.')
  }
  const updateSetting = async (updates: Partial<TreeSettings>) => {
    if (!supabase) return
    const { error } = await supabase.from('tree_settings').update(updates).eq('id', 1)
    if (error) return onNotify(`Could not update tree settings: ${error.message}`, 'error')
    const next = { accepting_wishes: accepting, visitor_replies_enabled: visitorReplies, ornament_style: ornamentStyle, ...updates }
    setAccepting(next.accepting_wishes)
    setVisitorReplies(next.visitor_replies_enabled)
    setOrnamentStyle(next.ornament_style)
    onUpdateSettings(next)
    onNotify('Tree settings updated.')
  }
  const moderateWish = async (wish: PrivateWish) => {
    if (!supabase) return
    const { error } = await supabase.from('wishes').update({ is_moderated: !wish.is_moderated }).eq('id', wish.id)
    if (error) return onNotify(`Could not update moderation: ${error.message}`, 'error')
    onNotify(wish.is_moderated ? 'Wish restored to the tree.' : 'Wish hidden from the public tree.')
    await loadAdminData()
    await onRefresh()
  }
  const removeWish = async (wish: PrivateWish) => {
    if (!supabase || !window.confirm('Remove this wish from the tree? This cannot be undone.')) return
    const { error } = await supabase.from('wishes').delete().eq('id', wish.id)
    if (error) return onNotify(`Could not remove wish: ${error.message}`, 'error')
    onNotify('Wish removed from the tree.')
    void loadAdminData()
    void onRefresh()
  }

  return (
    <motion.section className="admin-page" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .32 }}>
      <Snow />
      <header className="admin-nav"><button className="back-button" onClick={onBack}><ArrowLeft size={16} /> Return to tree</button><div className="admin-brand"><ShieldCheck size={17} /> ADEEP'S TREE <span>/ ADMIN</span></div><span className="secure-label"><LockKeyhole size={13} /> SECURE SPACE</span></header>
      {!session ? <div className="admin-gate"><div className="modal-top-icon"><LockKeyhole /></div><div className="modal-eyebrow">RESTRICTED ACCESS</div><h1>This little corner<br /><em>is just for Adeep.</em></h1><p>Sign in with your authorized admin account to open the dashboard.</p><button className="primary-button" onClick={onSignIn}><LogIn size={16} /> Sign in securely</button></div>
        : !isAdmin ? <div className="admin-gate"><div className="modal-top-icon"><ShieldCheck /></div><div className="modal-eyebrow">ADMIN ACCESS ONLY</div><h1>You're not on<br /><em>the guest list.</em></h1><p>This account does not have admin access. Your wishes remain private and safe.</p><button className="primary-button" onClick={onSignIn}><LogIn size={16} /> Switch to admin account</button><button className="back-button" onClick={onBack}><ArrowLeft size={16} /> Back to the tree</button></div>
        : <div className="dashboard">
          <div className="dashboard-heading"><div><div className="eyebrow"><span /> YOUR LITTLE CONTROL ROOM</div><h1>Good evening, <em>Adeep.</em></h1><p>The tree is looking lovely. Here's what the season is bringing.</p></div><button className={`accept-toggle ${accepting ? 'is-on' : ''}`} onClick={() => void toggleAccepting()}><span className="accept-dot" /> {accepting ? 'Accepting wishes' : 'Wishes paused'} <ChevronDown size={14} /></button></div>
          <div className="stats-grid">
            <Stat icon={<TreePine size={18} />} label="Total wishes" value={privateWishes.length} />
            <Stat icon={<LockKeyhole size={18} />} label="Anonymous" value={privateWishes.filter((w) => w.is_anonymous).length} />
            <Stat icon={<Mail size={18} />} label="Replies sent" value={replyCounts} />
            <Stat icon={<MessageCircle size={18} />} label="Need a reply" value={unanswered} warm />
          </div>
          <div className="admin-dashboard-tabs" role="tablist" aria-label="Admin inbox">
            <button className={dashboardTab === 'wishes' ? 'active' : ''} onClick={() => setDashboardTab('wishes')} role="tab" aria-selected={dashboardTab === 'wishes'}><TreePine size={14} /> Christmas wishes</button>
            <button className={dashboardTab === 'resolutions' ? 'active' : ''} onClick={() => setDashboardTab('resolutions')} role="tab" aria-selected={dashboardTab === 'resolutions'}><Sparkles size={14} /> 2027 resolutions</button>
          </div>
          {dashboardTab === 'resolutions' && <ResolutionAdminInbox onNotify={onNotify} />}
          {dashboardTab === 'wishes' && <>
          <div className="dashboard-list">
            <div className="list-toolbar"><div><h2>Wish inbox</h2><span>{filtered.length} {filtered.length === 1 ? 'wish' : 'wishes'}</span></div><div className="list-controls"><label className="search-field"><Search size={15} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search wishes..." /></label><select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter wishes"><option value="all">All wishes</option><option value="anonymous">Anonymous</option><option value="public">Public</option><option value="unanswered">Unanswered</option></select></div></div>
            <div className="wish-inbox">
              {filtered.map((wish) => <article className="inbox-row" key={wish.id}>
                <div className={`inbox-avatar ${wish.is_anonymous ? 'anon-avatar' : ''}`}>{wish.is_anonymous ? '✦' : wish.display_name.slice(0, 1).toUpperCase()}</div>
                <div className="inbox-wish"><div className="inbox-meta"><strong>{wish.is_anonymous ? 'Anonymous' : wish.display_name}</strong>{wish.is_anonymous && <span className="anon-tag">PRIVATE IDENTITY</span>}<time>{formatDate(wish.created_at)}</time></div><p>{wish.wish}</p></div>
                <span className={`answer-tag ${wish.has_admin_reply ? 'answered' : ''}`}>{wish.has_admin_reply ? 'Replied' : 'Needs reply'}</span>
                <button className="moderate-button" onClick={() => void moderateWish(wish)}>{wish.is_moderated ? 'Restore' : 'Hide'}</button>
                <button className="row-open" onClick={() => setSelected(wish)} aria-label="Open wish"><ArrowRight size={17} /></button>
                <button className="row-delete" onClick={() => void removeWish(wish)} aria-label="Delete wish"><X size={16} /></button>
              </article>)}
              {filtered.length === 0 && <div className="empty-inbox"><Sparkles size={22} /><p>No wishes in this little corner yet.</p></div>}
            </div>
          </div>
          <div className="admin-settings-note"><Settings2 size={16} /><span>Tree settings</span>
            <label className="decoration-setting">Ornaments
              <select value={ornamentStyle} onChange={(event) => void updateSetting({ ornament_style: event.target.value as TreeSettings['ornament_style'] })}>
                <option value="classic">Classic gold</option><option value="berry">Winter berry</option><option value="frost">Silver frost</option>
              </select>
            </label>
            <button className={`visitor-replies-setting ${visitorReplies ? 'enabled' : ''}`} onClick={() => void updateSetting({ visitor_replies_enabled: !visitorReplies })}>
              Visitor replies {visitorReplies ? 'on' : 'off'}
            </button>
          </div>
          </>}
          <Footer onAdmin={onBack} />
          {selected && <AdminWishEditor wish={selected} onClose={() => setSelected(null)} onNotify={onNotify} onSaved={() => { void loadAdminData(); void onRefresh() }} />}
        </div>}
    </motion.section>
  )
}

function Stat({ icon, label, value, warm = false }: { icon: React.ReactNode; label: string; value: number; warm?: boolean }) {
  return <div className="stat-card"><span className={`stat-icon ${warm ? 'warm' : ''}`}>{icon}</span><div><span>{label}</span><strong>{value}</strong></div></div>
}

function ResolutionAdminInbox({ onNotify }: { onNotify: (text: string, kind?: Toast['kind']) => void }) {
  const [resolutions, setResolutions] = useState<PrivateResolution[]>([])
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<PrivateResolution | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    const load = async () => {
      if (!supabase) { setLoading(false); return }
      const { data, error } = await supabase.from('admin_resolutions').select('*').order('created_at', { ascending: false })
      if (error) onNotify(`Could not load private resolutions: ${error.message}`, 'error')
      if (active) {
        setResolutions(data ?? [])
        setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [onNotify])
  const filtered = resolutions.filter((item) => `${item.author_email ?? ''} ${item.resolution} ${item.user_id}`.toLowerCase().includes(search.toLowerCase()))
  return <>
    <div className="resolution-admin-summary">
      <div><Sparkles size={17} /><strong>{resolutions.length}</strong><span>private resolutions</span></div>
      <p>Only your admin account can connect a star to its original resolution.</p>
    </div>
    <div className="dashboard-list resolution-admin-list">
      <div className="list-toolbar"><div><h2>Resolution constellation</h2><span>{filtered.length} private entries</span></div><label className="search-field"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search privately..." /></label></div>
      {loading ? <div className="empty-inbox"><Sparkles size={22} /><p>Reading the private constellation...</p></div> : filtered.length ? filtered.map((item) => <article className="resolution-admin-row" key={item.id}>
        <div className="resolution-admin-star">✦</div>
        <div className="resolution-admin-meta"><strong>{item.author_email ?? (item.user_id ? `Member ${item.user_id.slice(0, 8)}` : 'Original account removed')}</strong><time>{formatDate(item.created_at)}</time><p>{item.resolution}</p><small>Sky position · {item.star_x?.toFixed(1)}% across, {item.star_y?.toFixed(1)}% high</small></div>
        <button className="moderate-button" onClick={() => setSelected(item)}>Private details</button>
      </article>) : <div className="empty-inbox"><Sparkles size={22} /><p>No resolutions in this little constellation yet.</p></div>}
    </div>
    {selected && <Modal onClose={() => setSelected(null)} wide>
      <div className="resolution-modal-symbol">✦</div><div className="modal-eyebrow">ADMIN · PRIVATE STAR RECORD</div><h2>A promise for <em>2027.</em></h2>
      <div className="admin-resolution-owner"><LockKeyhole size={13} /> {selected.author_email ?? selected.user_id ?? 'Original account removed'}</div>
      <blockquote>{selected.resolution}</blockquote>
      <p className="admin-resolution-id">Constellation location · {selected.star_x?.toFixed(1)}% across · {selected.star_y?.toFixed(1)}% high</p>
      <p className="admin-resolution-id">Star record · {selected.id}</p>
      <div className="modal-privacy"><LockKeyhole size={12} /> Visible only in this authorized admin dashboard</div>
    </Modal>}
  </>
}

function AdminWishEditor({ wish, onClose, onNotify, onSaved }: { wish: PrivateWish; onClose: () => void; onNotify: (text: string, kind?: Toast['kind']) => void; onSaved: () => void }) {
  const [reply, setReply] = useState('')
  const [existing, setExisting] = useState<WishReply[]>([])
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!supabase) return
    void supabase.from('wish_replies').select('*').eq('wish_id', wish.id).order('created_at', { ascending: true }).then(({ data, error }) => {
      if (error) onNotify(`Could not load replies: ${error.message}`, 'error')
      setExisting(data ?? [])
    })
  }, [wish.id, onNotify])
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    const { data: userData } = await supabase.auth.getUser()
    if (!userData.user) { setBusy(false); return onNotify('Your admin session expired. Please sign in again.', 'error') }
    const { error } = await supabase.from('wish_replies').insert({ wish_id: wish.id, author_id: userData.user.id, body: reply.trim() })
    setBusy(false)
    if (error) return onNotify(`Reply could not be sent: ${error.message}`, 'error')
    setReply('')
    onNotify('Your personal note has been delivered 💌')
    const { data } = await supabase.from('wish_replies').select('*').eq('wish_id', wish.id).order('created_at', { ascending: true })
    setExisting(data ?? [])
    onSaved()
  }
  const editReply = async (item: WishReply) => {
    const body = window.prompt('Edit your reply:', item.body)
    if (body === null || !body.trim() || !supabase) return
    const { error } = await supabase.from('wish_replies').update({ body: body.trim() }).eq('id', item.id)
    if (error) return onNotify(`Could not edit reply: ${error.message}`, 'error')
    onNotify('Reply updated.')
    const { data } = await supabase.from('wish_replies').select('*').eq('wish_id', wish.id).order('created_at', { ascending: true })
    setExisting(data ?? [])
    onSaved()
  }
  const deleteReply = async (item: WishReply) => {
    if (!window.confirm('Delete this reply?') || !supabase) return
    const { error } = await supabase.from('wish_replies').delete().eq('id', item.id)
    if (error) return onNotify(`Could not delete reply: ${error.message}`, 'error')
    setExisting((items) => items.filter((replyItem) => replyItem.id !== item.id))
    onNotify('Reply deleted.')
    onSaved()
  }
  return <Modal onClose={onClose} wide>
    <div className="wish-detail-top"><span className="detail-ornament">✦</span><span className="detail-date">{formatDate(wish.created_at)}</span></div>
    <div className="modal-eyebrow">PRIVATE WISH INBOX</div>
    <h2 className="wish-author">{wish.is_anonymous ? wish.display_name : wish.display_name}<span>'s wish</span></h2>
    {wish.is_anonymous &&     <div className="private-id"><LockKeyhole size={13} /> Private identity: {wish.display_name}{wish.author_email ? ` · ${wish.author_email}` : ''} <span>(only visible to you)</span></div>}
    <blockquote>{wish.wish}</blockquote>
    <div className="reply-section">
      <div className="reply-heading"><MessageCircle size={16} /><span>Private conversation</span></div>
      {existing.map((item) => <div className="reply-card admin-reply-card" key={item.id}><div>You <span>{formatDate(item.created_at)}</span><div className="reply-edit-actions"><button onClick={() => void editReply(item)}>Edit</button><button onClick={() => void deleteReply(item)}>Delete</button></div></div><p>{item.body}</p></div>)}
      <form className="reply-form" onSubmit={(event) => void submit(event)}><textarea value={reply} onChange={(event) => setReply(event.target.value)} maxLength={1000} rows={3} placeholder="Write a personal reply..." required /><button disabled={busy || !reply.trim()} aria-label="Send reply"><ArrowRight size={17} /></button></form>
    </div>
    <div className="modal-privacy"><LockKeyhole size={12} /> Only you and the wish's author can see this conversation</div>
  </Modal>
}

function SantaDelivery({ wish, reducedMotion }: { wish: string; reducedMotion: boolean }) {
  return <motion.div className="santa-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} aria-live="polite">
    {!reducedMotion && <motion.div className="santa-track" initial={{ x: '-35vw', y: 40 }} animate={{ x: '45vw', y: [40, -8, 0] }} transition={{ duration: 3.8, ease: 'easeInOut' }}>
      <span className="santa-emoji">🎅</span><span className="santa-bag">🎁</span><span className="santa-trail">✦ · ✧ · ✦</span>
    </motion.div>}
    {!reducedMotion && <motion.div className="wish-delivery-token" initial={{ x: '-28vw', y: '8vh', opacity: 0, scale: .8 }} animate={{ x: ['-12vw', '13vw', '0vw'], y: ['8vh', '-9vh', '-19vh'], opacity: [0, 1, 1, 0], scale: [.8, 1, 1, .18] }} transition={{ duration: 3.3, delay: .45, ease: 'easeInOut' }}><span>✦</span>{wish}</motion.div>}
    <motion.div className="delivery-card" initial={{ opacity: 0, y: 14, scale: .94 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: reducedMotion ? 0 : 3.2 }}>
      <span>🎄</span><p>Your wish has found its place on the tree!</p><i>✦</i>
    </motion.div>
  </motion.div>
}

function Modal({ children, onClose, wide = false }: { children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', keyDown)
    return () => window.removeEventListener('keydown', keyDown)
  }, [onClose])
  return <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <motion.div className={`modal-card ${wide ? 'modal-wide' : ''}`} initial={{ opacity: 0, y: 22, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} transition={{ duration: .22 }} role="dialog" aria-modal="true">
      <button className="modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button>{children}
    </motion.div>
  </motion.div>
}

export default App
