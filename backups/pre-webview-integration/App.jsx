import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { MapContainer, TileLayer, Polyline, Marker, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import './App.css'

const KEY = 'goreha_running_pro_workouts'

function distanceBetween(a, b) {
  const R = 6371000
  const rad = n => n * Math.PI / 180
  const dLat = rad(b.latitude - a.latitude)
  const dLon = rad(b.longitude - a.longitude)
  const x = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) *
    Math.sin(dLon / 2) ** 2
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))
}


function bearingBetween(a, b) {
  const rad = n => n * Math.PI / 180
  const deg = n => (n * 180 / Math.PI + 360) % 360
  const lat1 = rad(a.latitude)
  const lat2 = rad(b.latitude)
  const dLon = rad(b.longitude - a.longitude)
  const y = Math.sin(dLon) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon)
  return deg(Math.atan2(y, x))
}

function FollowMap({ position }) {
  const map = useMap()
  useEffect(() => {
    if (position) {
      map.panTo([position.latitude, position.longitude], { animate: false })
    }
  }, [map, position])
  return null
}

function App() {
  const [tab, setTab] = useState('Home')
  const [status, setStatus] = useState('idle')
  const [seconds, setSeconds] = useState(0)
  const [distance, setDistance] = useState(0)
  const [speed, setSpeed] = useState(0)
  const [gps, setGps] = useState('GPS NOT STARTED')
  const [gpsError, setGpsError] = useState('')
  const [route, setRoute] = useState([])
  const [currentLocation, setCurrentLocation] = useState(null)
  const [heading, setHeading] = useState(0)
  const [history, setHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]') }
    catch { return [] }
  })
  const [voice, setVoice] = useState(true)
  const [language, setLanguage] = useState('SW')
  const [weight, setWeight] = useState(70)
  const [musicName, setMusicName] = useState('')
  const [musicPlaying, setMusicPlaying] = useState(false)
  const [goal, setGoal] = useState(5)
  const watchRef = useRef(null)
  const lastFix = useRef(null)
  const audioRef = useRef(null)
  const fileRef = useRef(null)
  const lastVoiceKm = useRef(0)
  const lastCoachSecond = useRef(0)
  const speechQueue = useRef([])
  const speakingNow = useRef(false)
  const coachPhraseIndex = useRef(0)


  const hours = String(Math.floor(seconds / 3600)).padStart(2, '0')
  const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')
  const secs = String(seconds % 60).padStart(2, '0')
  const duration = `${hours}:${minutes}:${secs}`
  const pace = speed > 0.15 ? (60 / speed).toFixed(2).replace('.', ':') : '--:--'
  const calories = Math.round(distance * Number(weight || 70))
  const avgPace = distance > 0 ? (seconds / 60 / distance).toFixed(2).replace('.', ':') : '--:--'

  useEffect(() => {
    if (status !== 'running') return
    const timer = setInterval(() => setSeconds(s => s + 1), 1000)
    return () => clearInterval(timer)
  }, [status])

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(history))
  }, [history])

  useEffect(() => {
    if (status !== 'running' || !voice) return

    const completedKm = Math.floor(distance)

    if (completedKm > lastVoiceKm.current) {
      lastVoiceKm.current = completedKm

      const messages = language === 'SW'
        ? [
            `Hongera! Umekamilisha kilomita ${completedKm}. Dumisha mwendo wako na endelea vizuri.`,
            `Kazi nzuri! Umefika kilomita ${completedKm}. Pumua vizuri na zingatia hatua zako.`,
            `Vizuri sana! Kilomita ${completedKm} zimekamilika. Endelea kujenga uwezo wako.`
          ]
        : [
            `Excellent! You have completed ${completedKm} kilometres. Keep up the good work.`,
            `Great progress! ${completedKm} kilometres completed. Maintain a comfortable rhythm.`,
            `Well done! Stay focused and keep moving towards your goal.`
          ]

      const message = messages[coachPhraseIndex.current % messages.length]
      coachPhraseIndex.current++
      speak(message)
    }
  }, [distance, status, voice, language])

  useEffect(() => {
    if (status !== 'running' || !voice || seconds === 0) return
    if (seconds % 45 !== 0 || lastCoachSecond.current === seconds) return

    lastCoachSecond.current = seconds
    if (speed < 0.5) return

    let message

    if (language === 'SW') {
      if (speed > 13.5) {
        message = 'Kasi yako iko juu. Punguza mwendo kidogo na zingatia usalama.'
      } else if (speed < 5.5) {
        message = 'Endelea kujenga stamina. Ongeza mwendo taratibu kama unajisikia vizuri.'
      } else {
        message = 'Mwendo wako ni mzuri. Endelea kupumua vizuri na kudumisha kasi hiyo.'
      }
    } else {
      if (speed > 13.5) {
        message = 'Your speed is high. Slow down slightly and stay safe.'
      } else if (speed < 5.5) {
        message = 'Keep building your stamina. Increase your pace gradually if comfortable.'
      } else {
        message = 'You are maintaining a good rhythm. Keep breathing steadily.'
      }
    }

    speak(message)
  }, [seconds, status, voice, language, speed])

  function drainSpeechQueue() {
    if (speakingNow.current || speechQueue.current.length === 0) return
    if (!('speechSynthesis' in window)) return

    const message = speechQueue.current.shift()
    const utterance = new SpeechSynthesisUtterance(message)
    const voices = window.speechSynthesis.getVoices()

    utterance.lang = language === 'SW' ? 'sw-TZ' : 'en-US'
    utterance.rate = language === 'SW' ? 0.88 : 0.94
    utterance.pitch = 1.02
    utterance.volume = 1

    const selectedVoice = language === 'SW'
      ? voices.find(v => v.lang.toLowerCase() === 'sw-tz') ||
        voices.find(v => v.lang.toLowerCase().startsWith('sw'))
      : voices.find(v => v.lang.toLowerCase() === 'en-us') ||
        voices.find(v => v.lang.toLowerCase().startsWith('en'))

    if (selectedVoice) utterance.voice = selectedVoice

    speakingNow.current = true

    utterance.onend = () => {
      speakingNow.current = false
      drainSpeechQueue()
    }

    utterance.onerror = () => {
      speakingNow.current = false
      drainSpeechQueue()
    }

    window.speechSynthesis.speak(utterance)
  }

  function speak(message, priority = false) {
    if (!voice || !('speechSynthesis' in window)) return

    if (priority) {
      speechQueue.current = []
      window.speechSynthesis.cancel()
      speakingNow.current = false
    }

    if (speechQueue.current.length >= 2) return

    speechQueue.current.push(message)
    drainSpeechQueue()
  }

  function clearWatch() {
    if (watchRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchRef.current)
      watchRef.current = null
    }
    lastFix.current = null
  }

  function startGPS() {
    if (!navigator.geolocation) {
      setGps('GPS NOT SUPPORTED')
      setGpsError('Browser hii haiungi mkono GPS. Tumia Chrome kwenye simu.')
      return
    }

    setGps('SEARCHING FOR GPS...')
    setGpsError('')

    watchRef.current = navigator.geolocation.watchPosition(position => {
      const point = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy
      }

      if (point.accuracy > 30) {
        setGps(`GPS ACCURACY LOW · ${Math.round(point.accuracy)}m`)
        return
      }

      setGps(`GPS CONNECTED · ±${Math.round(point.accuracy)}m`)

      const timestamp = position.timestamp

      if (!lastFix.current) {
        lastFix.current = { ...point, timestamp }
        setCurrentLocation(point)
        setRoute(old => old.length ? old : [point])
        return
      }

      const previous = lastFix.current
      const delta = distanceBetween(previous, point)
      const elapsed = Math.max(0.5, (timestamp - previous.timestamp) / 1000)
      const reportedSpeed = position.coords.speed
      const measuredSpeed =
        reportedSpeed != null && reportedSpeed > 0
          ? reportedSpeed
          : delta / elapsed

      // Ruka kubwa au GPS jump: kataa point na anza kipimo upya.
      if (delta > 80 || measuredSpeed > 8.5) {
        lastFix.current = { ...point, timestamp }
        setSpeed(0)
        return
      }

      // Chuja GPS drift. Point ndogo hukusanywa kabla ya kukubali movement.
      const minimumMovement = Math.max(5, point.accuracy * 0.45)

      if (delta >= minimumMovement && measuredSpeed >= 0.65) {
        setDistance(old => old + delta / 1000)
        setSpeed(measuredSpeed * 3.6)
        setHeading(
          Number.isFinite(position.coords.heading)
            ? position.coords.heading
            : bearingBetween(previous, point)
        )
        setCurrentLocation(point)
        setRoute(old => [...old, point].slice(-500))
        lastFix.current = { ...point, timestamp }
      } else if (measuredSpeed < 0.65) {
        setSpeed(0)
      }
    }, error => {
      const messages = {
        1: 'Ruhusu Chrome kutumia location ya simu.',
        2: 'GPS haipatikani. Hakikisha Location imewashwa.',
        3: 'GPS imechukua muda mrefu kujibu. Jaribu tena.'
      }
      setGps('GPS UNAVAILABLE')
      setGpsError(messages[error.code] || 'Imeshindikana kupata GPS.')
    }, {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 20000
    })
  }

  function startRun() {
    if (status === 'idle') {
      setSeconds(0)
      setDistance(0)
      setSpeed(0)
      setRoute([])
      setCurrentLocation(null)
      setHeading(0)
      lastVoiceKm.current = 0
    }
    setStatus('running')
    startGPS()
    speak(language === 'SW' ? 'Karibu kwenye GOREHA Running Pro. Mazoezi yako yameanza. Anza kwa mwendo wa utulivu na zingatia pumzi yako.' : 'Welcome to GOREHA Running Pro. Your run has started. Begin at a comfortable pace and focus on your breathing.')
  }

  function pauseRun() {
    clearWatch()
    setStatus('paused')
    setSpeed(0)
    setGps('GPS PAUSED')
    speak(language === 'SW' ? 'Mazoezi yamesitishwa. Pumzika na jiandae kuendelea pale utakapokuwa tayari.' : 'Your workout is paused.')
  }

  function stopRun() {
    clearWatch()
    if (seconds > 0 || distance > 0) {
      const workout = {
        id: Date.now(),
        distance: Number(distance.toFixed(3)),
        seconds,
        calories,
        pace: avgPace,
        date: new Date().toLocaleString()
      }
      setHistory(old => [workout, ...old])
    }
    setStatus('idle')
    setSeconds(0)
    setDistance(0)
    setSpeed(0)
    setRoute([])
      setCurrentLocation(null)
      setHeading(0)
    setGps('GPS NOT STARTED')
    setGpsError('')
    speak(language === 'SW' ? 'Hongera! Mazoezi yako yamehifadhiwa. Umefanya kazi nzuri leo.' : 'Workout saved. Well done!', true)
  }

  function routePoints() {
    if (route.length < 2) return ''
    const lats = route.map(p => p.latitude)
    const lons = route.map(p => p.longitude)
    const minLat = Math.min(...lats), maxLat = Math.max(...lats)
    const minLon = Math.min(...lons), maxLon = Math.max(...lons)
    return route.map(p => {
      const x = 12 + ((p.longitude - minLon) / (maxLon - minLon || 1)) * 276
      const y = 108 - ((p.latitude - minLat) / (maxLat - minLat || 1)) * 96
      return `${x},${y}`
    }).join(' ')
  }

  function selectMusic(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.src = URL.createObjectURL(file)
      audioRef.current.play().then(() => setMusicPlaying(true)).catch(() => setMusicPlaying(false))
    }
    setMusicName(file.name)
  }

  function toggleMusic() {
    if (!audioRef.current?.src) {
      fileRef.current?.click()
      return
    }
    if (musicPlaying) {
      audioRef.current.pause()
      setMusicPlaying(false)
    } else {
      audioRef.current.play().then(() => setMusicPlaying(true)).catch(() => setMusicPlaying(false))
    }
  }

  const totalKm = history.reduce((sum, item) => sum + item.distance, 0)
  const totalCalories = history.reduce((sum, item) => sum + item.calories, 0)

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">G</div>
          <div><div className="brand-name">GOREHA</div><div className="brand-sub">RUNNING PRO</div></div>
        </div>
        <div className="top-actions"><span className="secure-dot"/> OFFLINE READY</div>
      </header>

      <main>
        {tab === 'Home' && <>
          <section className="hero">
            <div className="hero-copy">
              <p className="eyebrow">GOREHA GLOBAL TECHNOLOGIES</p>
              <h1>GO BEYOND<br/><span>YOUR LIMITS.</span></h1>
              <p className="hero-description">Train with purpose. Measure your progress.</p>
            </div>
            <div className="hero-orbit"><div className="orbit-ring"/><div className="runner-icon">🏃</div><span className="orbit-label">RUN • TRACK • GROW</span></div>
          </section>

          <div className="section-heading"><div><span className="live-dot"/> LIVE WORKOUT</div><span className={`status-pill ${status}`}>{status === 'running' ? '● RUNNING' : status === 'paused' ? 'Ⅱ PAUSED' : 'READY'}</span></div>

          <section className="distance-card">
            <div className="distance-top"><span>YOUR DISTANCE</span><span className="unit-chip">KM</span></div>
            <div className="distance-value">{distance.toFixed(2)}<small> km</small></div>
            <div className="distance-progress"><span style={{width:`${Math.min(distance / Math.max(goal, 1) * 100, 100)}%`}}/></div>
            <div className="distance-bottom"><span>DAILY GOAL · {goal} KM</span><span>{Math.min(100, Math.round(distance / Math.max(goal,1) * 100))}% COMPLETE</span></div>
          </section>

          <section className="metrics-grid">
            <Metric icon="◷" label="DURATION" value={duration} unit="TIME"/>
            <Metric icon="↗" label="SPEED" value={speed.toFixed(1)} unit="KM/H"/>
            <Metric icon="⌁" label="CURRENT PACE" value={pace} unit="MIN/KM"/>
            <Metric icon="♨" label="CALORIES" value={calories} unit="KCAL · EST."/>
          </section>

          <section className="run-controls">
            {status === 'running'
              ? <button className="main-action pause-action" onClick={pauseRun}>Ⅱ &nbsp; PAUSE WORKOUT</button>
              : <button className="main-action" onClick={startRun}>{status === 'paused' ? '▶  RESUME WORKOUT' : '▶  START RUNNING'}</button>}
            {status !== 'idle' && <button className="stop-action" onClick={stopRun}>■ &nbsp; FINISH & SAVE WORKOUT</button>}
            <p className="action-caption">{status === 'idle' ? 'Start a session to begin real GPS tracking.' : status === 'paused' ? 'Session paused. Resume when you are ready.' : 'Keep your phone location enabled during your run.'}</p>
          </section>

          <section className="section-heading map-heading"><div>⌖ &nbsp; GPS ROUTE</div><span className="gps-state">{gps}</span></section>
          <section className="map-card">
            <MapContainer
              center={[-6.163, 35.751]}
              zoom={16}
              scrollWheelZoom={true}
              style={{ height: '100%', width: '100%' }}
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <FollowMap position={currentLocation} />
              {route.length > 1 && (
                <Polyline
                  positions={route.map(p => [p.latitude, p.longitude])}
                  pathOptions={{ color: '#19cbb8', weight: 5, opacity: 0.9 }}
                />
              )}
              {currentLocation && (
                <Marker
                  position={[currentLocation.latitude, currentLocation.longitude]}
                  icon={L.divIcon({
                    className: 'runner-marker-shell',
                    html: `<div class="runner-direction" style="transform:rotate(${heading}deg)">➤</div>`,
                    iconSize: [34, 34],
                    iconAnchor: [17, 17]
                  })}
                />
              )}
            </MapContainer>
            <div className="map-footer">
              <span>LIVE GPS ROUTE</span>
              <span>{route.length} LOCATION POINTS</span>
            </div>
          </section>
          {gpsError && <div className="error-message">⚠ {gpsError}</div>}

          <section className="quick-grid">
            <div className="quick-card"><span className="quick-icon aqua">◉</span><div><b>GPS STATUS</b><small>{gps}</small></div></div>
            <div className="quick-card" onClick={toggleMusic}><span className="quick-icon gold">♫</span><div><b>RUNNING MUSIC</b><small>{musicName || 'Choose music from phone'}</small></div></div>
          </section>
        </>}


        {tab === 'History' && <section className="page-section history-page">
          <div className="history-heading">
            <p className="eyebrow">YOUR TRAINING JOURNEY</p>
            <h1 className="page-title">RUNNING <span>HISTORY</span></h1>
            <p className="history-subtitle">Every run makes you stronger. Track your progress.</p>
          </div>

          <div className="history-total-card">
            <div className="history-total-top">
              <span>ALL-TIME DISTANCE</span>
              <span className="history-trophy">🏆 YOUR JOURNEY</span>
            </div>
            <div className="history-total-number">{totalKm.toFixed(2)} <small>KM</small></div>
            <div className="history-total-bottom">
              <span>{history.length} WORKOUTS COMPLETED</span>
              <span>KEEP MOVING ↗</span>
            </div>
          </div>

          <div className="history-stats-grid">
            <div className="history-stat">
              <span>🏃</span>
              <small>LONGEST RUN</small>
              <b>{history.length ? Math.max(...history.map(x => Number(x.distance) || 0)).toFixed(2) : '0.00'} <i>KM</i></b>
            </div>
            <div className="history-stat">
              <span>🔥</span>
              <small>TOTAL CALORIES</small>
              <b>{totalCalories} <i>KCAL</i></b>
            </div>
            <div className="history-stat">
              <span>◷</span>
              <small>WORKOUTS</small>
              <b>{history.length}</b>
            </div>
            <div className="history-stat">
              <span>🎯</span>
              <small>AVERAGE DISTANCE</small>
              <b>{history.length ? (totalKm / history.length).toFixed(2) : '0.00'} <i>KM</i></b>
            </div>
          </div>

          <div className="history-chart-card">
            <div className="history-section-title">
              <div><small>YOUR PERFORMANCE</small><h2>RUN PROGRESS</h2></div>
              <span>LAST 7 RUNS</span>
            </div>
            {history.length === 0
              ? <div className="history-empty">Complete your first workout to see your progress here.</div>
              : <div className="history-bars">
                  {history.slice(0, 7).reverse().map((item, index) => {
                    const maxDistance = Math.max(...history.map(x => Number(x.distance) || 0), 0.01)
                    const barWidth = Math.max(5, (Number(item.distance) / maxDistance) * 100)
                    return <div className="history-bar-row" key={item.id}>
                      <span className="history-bar-label">{index + 1}</span>
                      <div className="history-bar-track">
                        <div className="history-bar-fill" style={{width: `${barWidth}%`}}/>
                      </div>
                      <b>{Number(item.distance).toFixed(2)} km</b>
                    </div>
                  })}
                </div>}
            <p className="history-chart-note">Each bar represents one saved workout. Longer bars mean longer runs.</p>
          </div>

          <div className="history-list-heading">
            <div><small>YOUR RECORD</small><h2>RECENT WORKOUTS</h2></div>
            <span>{history.length} SAVED</span>
          </div>

          {history.length === 0
            ? <Empty title="Your journey starts here" detail="Start running and save your first workout. Your achievements will appear here."/>
            : history.map((item, index) => <div className="history-premium-item" key={item.id}>
                <div className="history-run-icon">↗</div>
                <div className="history-run-details">
                  <b>{Number(item.distance).toFixed(2)} KM RUN</b>
                  <small>{item.date}</small>
                  <span>{Math.floor(item.seconds / 60)} min · {item.calories} kcal · {item.pace} min/km</span>
                </div>
                <div className="history-run-rank">#{history.length - index}</div>
              </div>)}

          <div className="history-motivation">
            <span>✦</span>
            <div><b>STAY CONSISTENT</b><p>Small steps every day create extraordinary results.</p></div>
          </div>
        </section>}
        {tab === 'Analytics' && <section className="page-section">
          <p className="eyebrow">DATA-DRIVEN PERFORMANCE</p><h1 className="page-title">YOUR <span>ANALYTICS</span></h1>
          <div className="analytics-hero"><small>ALL-TIME DISTANCE</small><b>{totalKm.toFixed(2)} <i>KM</i></b><span>Across {history.length} saved workouts</span></div>
          <div className="analytics-grid"><div className="analytics-card"><small>WORKOUTS</small><b>{history.length}</b></div><div className="analytics-card"><small>CALORIES</small><b>{totalCalories}</b></div><div className="analytics-card"><small>LONGEST RUN</small><b>{history.length ? Math.max(...history.map(x=>x.distance)).toFixed(2) : '0.00'} km</b></div><div className="analytics-card"><small>LAST RUN</small><b>{history.length ? history[0].distance.toFixed(2)+' km' : '—'}</b></div></div>
          <div className="note">Statistics are calculated from workouts saved on this device. Calorie values are estimates.</div>
        </section>}

        {tab === 'Profile' && <section className="page-section">
          <p className="eyebrow">GOREHA GLOBAL TECHNOLOGIES</p><h1 className="page-title">YOUR <span>PROFILE</span></h1>
          <div className="profile-card"><div className="profile-avatar">G</div><h2>GOREHA RUNNING PRO</h2><p>FOUNDER · GOREHA ROBERT JOSEPH</p><span>PERFORMANCE • DISCIPLINE • PROGRESS</span></div>
          <div className="settings-panel">
            <div className="setting-row"><div><b>Voice Coach</b><small>Spoken workout updates</small></div><button className={voice?'toggle active':'toggle'} onClick={()=>setVoice(!voice)}>{voice?'ON':'OFF'}</button></div>
            <div className="setting-row"><div><b>Coach language</b><small>Voice announcement language</small></div><div className="language-buttons"><button className={language==='SW'?'selected':''} onClick={()=>setLanguage('SW')}>SW</button><button className={language==='EN'?'selected':''} onClick={()=>setLanguage('EN')}>EN</button></div></div>
            <div className="setting-row"><div><b>Body weight</b><small>Used for calorie estimation</small></div><input className="weight-input" type="number" min="30" max="250" value={weight} onChange={e=>setWeight(e.target.value)}/></div>
            <div className="setting-row"><div><b>Daily distance goal</b><small>Your running target in KM</small></div><input className="weight-input" type="number" min="1" max="100" value={goal} onChange={e=>setGoal(Math.max(1,Number(e.target.value)))}/></div>
            <div className="setting-row"><div><b>Running music</b><small>{musicName || 'Select an audio file from your phone'}</small></div><button className="toggle active" onClick={()=>fileRef.current?.click()}>SELECT</button></div>
          </div>
          <button className="test-voice" onClick={()=>speak(language==='SW'?'Karibu GOREHA Running Pro. Jiandae kwa mazoezi.':'Welcome to GOREHA Running Pro. Get ready to run.')}>▶ TEST VOICE COACH</button>
          <div className="note">Your workout records and settings are stored locally in this browser. GPS requires location permission.</div>
        </section>}
      </main>

      <nav className="bottom-nav">
        { [['Home','⌂'],['History','◷'],['Analytics','▥'],['Profile','◉']].map(([name,icon])=><button key={name} className={tab===name?'nav-item selected':'nav-item'} onClick={()=>{setTab(name);window.scrollTo(0,0)}}><span>{icon}</span>{name}</button>)}
      </nav>
      <footer>GOREHA GLOBAL TECHNOLOGIES <span>•</span> BUILT TO GO BEYOND</footer>
      <input ref={fileRef} type="file" accept="audio/*" hidden onChange={selectMusic}/>
      <audio ref={audioRef} onEnded={()=>setMusicPlaying(false)}/>
    </div>
  )
}

function Metric({icon,label,value,unit}) {
  return <div className="metric-card"><div className="metric-top"><span>{icon}</span>{label}</div><strong>{value}</strong><small>{unit}</small></div>
}
function Empty({title,detail}) {
  return <div className="empty-state"><span>◷</span><h3>{title}</h3><p>{detail}</p></div>
}
export default App
