const languages = {
  english: {
    name: 'English',
    native: 'English',
    symbol: 'EN',
    code: 'en',
    accent: '#df684c',
    soft: '#f6ded7',
    greeting: 'Good morning',
    translation: 'A friendly greeting used before noon.',
    pronunciation: 'good MOR-ning',
    progress: 72,
    speechCode: 'en-US',
    countries: [
      ['🇺🇸', 'United States'],
      ['🇬🇧', 'United Kingdom'],
      ['🇨🇦', 'Canada'],
      ['🇦🇺', 'Australia'],
      ['🇳🇿', 'New Zealand'],
      ['🇮🇪', 'Ireland'],
    ],
  },
  mandarin: {
    name: 'Mandarin',
    native: '普通话',
    symbol: '普',
    code: 'zh',
    accent: '#b15342',
    soft: '#f1d9d4',
    greeting: '早上好',
    translation: 'Good morning',
    pronunciation: 'zǎoshang hǎo',
    progress: 46,
    speechCode: 'zh-CN',
    countries: [
      ['🇨🇳', 'China'],
      ['🇹🇼', 'Taiwan'],
      ['🇸🇬', 'Singapore'],
    ],
  },
  french: {
    name: 'French',
    native: 'Français',
    symbol: 'FR',
    code: 'fr',
    accent: '#3d6a99',
    soft: '#dce6f1',
    greeting: 'Bonjour',
    translation: 'Hello / Good morning',
    pronunciation: 'bon-ZHOOR',
    progress: 0,
    speechCode: 'fr-FR',
    countries: [
      ['🇫🇷', 'France'],
      ['🇨🇦', 'Canada'],
      ['🇧🇪', 'Belgium'],
      ['🇨🇭', 'Switzerland'],
      ['🇸🇳', 'Senegal'],
    ],
  },
  hindi: {
    name: 'Hindi',
    native: 'हिन्दी',
    symbol: 'हि',
    code: 'hi',
    accent: '#b8742a',
    soft: '#f4e5d1',
    greeting: 'नमस्ते',
    translation: 'Hello / Goodbye',
    pronunciation: 'namaste',
    progress: 0,
    speechCode: 'hi-IN',
    countries: [
      ['🇮🇳', 'India'],
      ['🇫🇯', 'Fiji'],
    ],
  },
  indonesian: {
    name: 'Indonesian',
    native: 'Bahasa Indonesia',
    symbol: 'ID',
    code: 'id',
    accent: '#3c8466',
    soft: '#d8ebe2',
    greeting: 'Selamat pagi',
    translation: 'Good morning',
    pronunciation: 'suh-LAH-mut PAH-gee',
    progress: 0,
    speechCode: 'id-ID',
    countries: [
      ['🇮🇩', 'Indonesia'],
    ],
  },
  spanish: {
    name: 'Spanish',
    native: 'Español',
    symbol: 'ES',
    code: 'es',
    accent: '#7b6a94',
    soft: '#e9e4ef',
    greeting: 'Buenos días',
    translation: 'Good morning',
    pronunciation: 'bweh-nos dee-as',
    progress: 58,
    speechCode: 'es-ES',
    countries: [
      ['🇪🇸', 'Spain'],
      ['🇲🇽', 'Mexico'],
      ['🇨🇴', 'Colombia'],
      ['🇦🇷', 'Argentina'],
    ],
  },
}

// Placeholder path for languages without a curriculum file yet (Spanish).
const placeholderLessons = [
  ['01', 'Everyday greetings', '8 words · 5 min', 'Current'],
  ['02', 'Introduce yourself', '12 words · 8 min', 'Next'],
  ['03', 'At the café', '10 words · 7 min', 'Locked'],
]

// The Project Teacher server (scripts/serve.py) serves this page on port 8095 and makes speech for any text.
// On another dev server the page still works: lesson audio comes from public/, other speech falls back to the browser.
// languages the app server can voice (teacher/audio.py VOICES); Spanish has no voice there yet
const VOICED = ['en', 'zh', 'fr', 'hi', 'id']
const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
// on a public copy (GitHub Pages) there is no app server: never reach into the visitor's own computer
const API = location.port === '8095' ? '' : LOCAL ? 'http://127.0.0.1:8095' : null

const app = document.querySelector('.app-shell')
const languageOptions = document.querySelector('#language-options')
const lessonList = document.querySelector('#lesson-list')
const roadmap = document.querySelector('#mandarin-roadmap')
const practiceCard = document.querySelector('#practice-card')
const revealButton = document.querySelector('#reveal-button')
const speakButton = document.querySelector('#speak-button')
const practiceListen = document.querySelector('#practice-listen')
const menuButton = document.querySelector('.menu-button')
const mobileMenu = document.querySelector('#mobile-menu')
const lessonView = document.querySelector('#lesson-view')
const phraseList = document.querySelector('#phrase-list')
const lessonDone = document.querySelector('#lesson-done')
const continueButton = document.querySelector('#continue-button')
const audioStatus = document.querySelector('#audio-status')

let currentLanguage = Object.hasOwn(languages, localStorage.getItem('tandem-language') || '') ? localStorage.getItem('tandem-language') : 'mandarin'
let activeLesson = 0
let answerRevealed = false
const curricula = {} // code -> curriculum JSON from /lessons/<code>.json
const completed = JSON.parse(localStorage.getItem('tandem-completed') || '{}') // unit id -> true

function icon(name) {
  return `<svg aria-hidden="true"><use href="#icon-${name}"></use></svg>`
}

function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

// ---------------------------------------------------------------- audio

const player = new Audio()
let playingButton = null

function stopAudio() {
  player.pause()
  document.querySelectorAll('.dialogue-line.speaking').forEach((el) => el.classList.remove('speaking'))
  window.speechSynthesis?.cancel()
  playingButton?.classList.remove('playing')
  playingButton = null
}

// playback speeds a learner can pick: full, 0.75x, 0.5x (each is its own recording, not a stretched file)
const SPEED_FACTOR = { normal: 1, '0.75': 0.75, '0.5': 0.5 }
// woman or man: every recording exists in both voices; the choice is remembered on this device
let voiceGender = localStorage.getItem('tandem-voice') === 'man' ? 'man' : 'woman'
function setVoice(gender) {
  voiceGender = gender
  localStorage.setItem('tandem-voice', gender)
  document.querySelectorAll('[data-voice]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.voice === gender)))
}
const speedName = (speed) => (speed === 'normal' ? '' : ` at ${speed}× speed`)

// Languages whose recordings have only a woman's voice so far (the Mac has no man's voice for them): the Man choice
// uses the device's own voice instead, a man's voice if the device has one (Windows does: Andika).
const ONE_VOICE = ['id']
// The browser does not say which of its voices are women and which are men, so this goes by the voices' names.
const VOICE_NAMES = {
  woman: /female|woman|samantha|victoria|karen|moira|tessa|fiona|zira|aria|jenny|hazel|susan|libby|sonia|natasha|amélie|amelie|audrey|aurélie|marie|julie|hortense|denise|eloise|vivienne|lekha|kalpana|swara|heera|damayanti|gadis|tingting|ting-ting|meijia|mei-jia|lili|xiaoxiao|xiaoyi|huihui|yaoyao|flo|sandy|shelley|grandma|catherine|sinji|yu-shu/i,
  man: /\bmale|\bman\b|daniel|alex\b|fred|aaron|arthur|rishi|david|mark|guy|ryan|george|thomas|jacques|paul|henri|claude|remy|hemant|madhur|prabhat|andika|ardi|kangkang|yunxi|yunyang|yunjian|eddy|rocko|reed|grandpa|ralph|bruce|li-mu/i,
}
const voiceGenderOf = (v) => VOICE_NAMES.woman.test(v.name) ? 'woman' : VOICE_NAMES.man.test(v.name) ? 'man' : null
function deviceVoice(speechCode, gender) {
  const all = window.speechSynthesis.getVoices()
  const norm = (l) => l.replace('_', '-').toLowerCase()
  const lang = speechCode.toLowerCase()
  const mine = all.filter((v) => norm(v.lang) === lang).concat(all.filter((v) => norm(v.lang).split('-')[0] === lang.split('-')[0] && norm(v.lang) !== lang))
  return mine.find((v) => voiceGenderOf(v) === gender) || null
}
if ('speechSynthesis' in window) {
  window.speechSynthesis.getVoices() // the list loads in the background; asking early means it is ready at the first Play
  window.speechSynthesis.addEventListener?.('voiceschanged', () => window.speechSynthesis.getVoices())
}

function browserSpeech(text, speechCode, speed = 'normal', gender = voiceGender) {
  if (!('speechSynthesis' in window)) return
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = speechCode
  const voice = deviceVoice(speechCode, gender)
  if (voice) utterance.voice = voice
  else if (gender === 'man') utterance.pitch = 0.75 // no man's voice on this device for this language: a lower voice
  utterance.rate = 0.95 * (SPEED_FACTOR[speed] || 1)
  utterance.onend = stopAudio
  window.speechSynthesis.speak(utterance)
}

// Plays a pre-made file, or asks the server to speak `text`; falls back to the browser's own voice.
function play({ url, text, speed = 'normal', button, voice = voiceGender }) {
  const language = languages[currentLanguage]
  const wasPlaying = button && button === playingButton
  stopAudio()
  if (wasPlaying) return // second press stops
  playingButton = button || null
  button?.classList.add('playing')
  audioStatus.textContent = `Playing${speedName(speed)}: ${text}`
  // the lesson recording first; if it is missing (say the lessons were rebuilt since this page loaded), the app
  // server records it on the spot in the same voice and speed. The browser's own voice is only a last resort.
  const oneVoice = voice === 'man' && ONE_VOICE.includes(language.code) // its recordings are all a woman's voice
  const sources = oneVoice ? [] : [url, API !== null && VOICED.includes(language.code)
    ? `${API}/api/speak?lang=${language.code}&speed=${speed}&voice=${voice}&text=${encodeURIComponent(text)}`
    : null].filter(Boolean)
  let attempt = 0
  const next = (failed = attempt) => {
    if (failed !== attempt) return // the error event and the rejected play() both report one failure
    if (playingButton !== (button || null)) return // stopped or replaced meanwhile
    attempt += 1
    const source = sources.shift()
    if (!source) {
      audioStatus.textContent = oneVoice
        ? `There is no man's recording in this language yet, so this uses your device's voice: ${text}`
        : API === null ? `Playing with your device's voice: ${text}`
        : `The app server is not running, so this uses your browser's basic voice: ${text}`
      return browserSpeech(text, language.speechCode, speed, voice)
    }
    const mine = attempt
    player.src = source
    player.onerror = () => next(mine)
    player.play().catch((err) => { if (err.name !== 'AbortError') next(mine) })
  }
  player.onended = stopAudio
  next(0)
}

// Finds a pre-made recording of `text` in the current language's lessons.
function lessonAudioFor(text) {
  const curriculum = curricula[languages[currentLanguage].code]
  if (!curriculum) return null
  const clean = (t) => t.replace(/[.!?。！？\s]/g, '').toLowerCase()
  for (const unit of [...curriculum.units, { items: curriculum.show || [] }]) {
    for (const x of [...unit.items.flatMap((item) => [item, item.word]), ...(unit.dialogue?.lines || [])]) {
      if (x && clean(x.text) === clean(text)) return x.audio
    }
  }
  return null
}

function playPhrase(text, button, speed = 'normal') {
  const audio = lessonAudioFor(text)
  const set = audio && (audio[voiceGender] || audio.woman || audio) // older lesson files had one voice
  play({ url: set && (set[speed] || set.normal), text, speed, button })
}

// ---------------------------------------------------------------- lessons

async function loadCurriculum(code) {
  if (code in curricula) return curricula[code]
  try {
    const response = await fetch(`lessons/${code}.json`)
    curricula[code] = response.ok ? prepare(await response.json()) : null
  } catch {
    curricula[code] = null
  }
  return curricula[code]
}

// Every unit gets a level (older files: 1). A level test has no items of its own: it quizzes the items of every
// lesson in its level, and the questions about that level's conversations. Each item remembers its own lesson.
function prepare(curriculum) {
  for (const unit of curriculum.units) {
    unit.level = unit.level || 1
    if (!unit.test) unit.items.forEach((item) => { item.src = unit })
  }
  for (const test of curriculum.units.filter((u) => u.test)) {
    const lessons = curriculum.units.filter((u) => u.level === test.level && !u.test)
    test.covers = lessons
    test.items = lessons.flatMap((u) => u.items)
    test.stories = lessons.flatMap((u) => (u.dialogue?.questions || []).map((q) => ({ ...q, story: u })))
  }
  return curriculum
}
const levelInfo = (level) => curricula[languages[currentLanguage].code]?.levels?.[level] || { title: '' }
// A level can be a side track (the Shanghai trip): it has a short label and opens after one unit (`after`), not
// after the level before it. Its first lesson is a "side start".
const lvName = (level) => levelInfo(level).label || `Level ${level}`
const sideStart = (list, i) => Boolean(list[i] && levelInfo(list[i].level).after) && (i === 0 || list[i - 1].level !== list[i].level)
const isSide = (u) => Boolean(u && levelInfo(u.level).after)
// the unit that comes after unit i on its own path: a side track's lessons follow each other; the main path skips
// over side tracks listed in between (the Shanghai trip sits right after the Level 1 test, where it opens)
function nextUnit(list, i) {
  if (isSide(list[i])) return list[i + 1]?.level === list[i].level ? list[i + 1] : null
  let j = i + 1
  while (list[j] && isSide(list[j])) j++
  return list[j] || null
}
function prevMain(list, i) {
  let j = i - 1
  while (j >= 0 && isSide(list[j])) j--
  return list[j]
}
// the side tracks a unit opens, e.g. passing the Level 1 test opens the Shanghai trip
const opensSide = (list, unit) => list.filter((u, i) => sideStart(list, i) && levelInfo(u.level).after === unit.id)

function units() {
  return curricula[languages[currentLanguage].code]?.units || null
}

function renderLanguageOptions() {
  languageOptions.innerHTML = Object.entries(languages).map(([key, language]) => {
    const flags = language.countries.map(([flag, country]) =>
      `<span class="flag" role="img" aria-label="${country}" title="${country}">${flag}</span>`
    ).join('')
    const more = key === 'spanish' ? '<span class="more-countries" aria-label="and more countries">+ more</span>' : ''

    return `
      <button type="button" data-language="${key}" class="${key === currentLanguage ? 'selected' : ''}" aria-pressed="${key === currentLanguage}">
        <span class="language-symbol">${language.symbol}</span>
        <span class="language-details">
          <strong>${language.name}</strong>
          <small>${language.native}</small>
          <span class="country-list">
            <b>Native in</b>
            <span class="flag-row">${flags}${more}</span>
          </span>
        </span>
        <span class="selection-mark">${icon('check')}</span>
      </button>
    `
  }).join('')
}

function renderLessons() {
  const list = units()
  if (!list) {
    lessonList.innerHTML = placeholderLessons.map(([number, title, detail, status], index) => {
      const isActive = index === activeLesson
      const isLocked = status === 'Locked'
      return `
        <button type="button" data-lesson="${index}" class="${isActive ? 'active' : ''} ${isLocked ? 'locked' : ''}" ${isLocked ? 'disabled' : ''}>
          <span class="lesson-number">${number}</span>
          <span class="lesson-copy"><strong>${title}</strong><small>${detail}</small></span>
          <span class="lesson-status">${isActive ? 'In progress' : status}</span>
          <span class="lesson-arrow">${icon('arrow')}</span>
        </button>
      `
    }).join('')
    return
  }
  const current = list[activeLesson] || list[0]
  const inLevel = list.filter((u) => u.level === current.level && !u.test)
  document.querySelector('#lesson-path-count').textContent = current.test
    ? `${lvName(current.level)} test`
    : `${lvName(current.level)} · lesson ${inLevel.indexOf(current) + 1} of ${inLevel.length}`
  lessonList.innerHTML = list.map((unit, index) => {
    const head = index === 0 || list[index - 1].level !== unit.level
      ? `<p class="level-head"><b>${esc(lvName(unit.level))}</b> ${levelInfo(unit.level).label ? '' : esc(levelInfo(unit.level).title)}<small>${esc(levelInfo(unit.level).about || '')}</small>${levelInfo(unit.level).link ? `<a class="level-link" href="${esc(levelInfo(unit.level).link.href)}">${esc(levelInfo(unit.level).link.text)} ${icon('arrow')}</a>` : ''}</p>` : ''
    const isActive = index === activeLesson
    const isDone = Boolean(completed[unit.id])
    const isLocked = !isUnlocked(index)
    const best = bestScore(unit.id)
    const status = isLocked ? 'Locked' : isDone ? `Passed${best !== null ? ` · ${best}%` : ''}` : best !== null ? `Best ${best}%` : isActive ? 'In progress' : 'Open'
    return `${head}
      <button type="button" data-lesson="${index}" class="${isActive ? 'active' : ''} ${isDone ? 'done' : ''} ${isLocked ? 'locked' : ''} ${unit.test ? 'level-test' : ''}" ${isLocked ? `disabled title="Pass ${esc(sideStart(list, index) ? list.find((u) => u.id === levelInfo(unit.level).after)?.title || '' : (isSide(unit) ? list[index - 1] : prevMain(list, index))?.title || '')} with 80% to unlock"` : ''}>
        <span class="lesson-number">${isDone ? icon('check') : unit.test ? '★' : String(index + 1).padStart(2, '0')}</span>
        <span class="lesson-copy"><strong>${esc(unit.title)}</strong><small>${esc(unit.detail)}</small></span>
        <span class="lesson-status">${status}</span>
        <span class="lesson-arrow">${icon('arrow')}</span>
      </button>
    `
  }).join('')
}

function writeButton(x) {
  const code = languages[currentLanguage].code
  if (code === 'hi' && DEVA.test(x.text)) {
    return `<button type="button" class="audio-button write-button" data-script="deva" data-write="${esc(x.text)}" data-pinyin="${esc(x.pinyin || '')}" aria-label="Practice writing ${esc(x.text)}">${icon('pen')} Write</button>`
  }
  if (code !== 'zh' || !HAN.test(x.text)) return ''
  return `<button type="button" class="audio-button write-button" data-write="${esc(x.text)}" data-pinyin="${esc(x.pinyin || '')}" aria-label="Practice writing ${esc(x.text)}">${icon('pen')} Write</button>`
}

function audioButtons(x, label) {
  if (!x.audio && !VOICED.includes(languages[currentLanguage].code)) return ''
  return `
    <span class="phrase-audio">
      ${writeButton(x)}
      <button type="button" class="audio-button" data-text="${esc(x.text)}" data-speed="normal" aria-label="Play ${esc(label)}">${icon('sound')} Play</button>
      <button type="button" class="audio-button speed-button" data-text="${esc(x.text)}" data-speed="0.75" aria-label="Play ${esc(label)} at 0.75 times speed">0.75×</button>
      <button type="button" class="audio-button speed-button" data-text="${esc(x.text)}" data-speed="0.5" aria-label="Play ${esc(label)} at half speed">0.5×</button>
    </span>
  `
}

function openLesson(index) {
  const list = units()
  if (!list || !list[index]) return
  const unit = list[index]
  const code = languages[currentLanguage].code
  const lang = code === 'zh' ? 'zh-CN' : code
  stopAudio()
  document.querySelector('#lesson-view-kicker').textContent = unit.test
    ? `${lvName(unit.level).toUpperCase()} · ${unit.detail.toUpperCase()}`
    : `${lvName(unit.level).toUpperCase()} · LESSON ${String(index + 1).padStart(2, '0')} · ${unit.detail.toUpperCase()}`
  document.querySelector('#lesson-view-title').textContent = unit.title
  document.querySelector('#lesson-view-goal').textContent = unit.goal
  document.querySelector('#lesson-view-tips').innerHTML = (unit.tips || []).map((tip) => `<li>${esc(tip)}</li>`).join('')
  renderLessonParts(unit, lang)
  phraseList.innerHTML = (unit.test ? [] : unit.items).map((item) => `
    <li class="phrase">
      <div class="phrase-head">
        <p class="phrase-text" lang="${lang}">${esc(item.text)}</p>
        ${audioButtons(item, item.text)}
      </div>
      <div>
        ${item.pinyin ? `<p class="phrase-pinyin">${esc(item.pinyin)}</p>` : ''}
        <p class="phrase-meaning">${esc(item.meaning)}</p>
        ${item.note ? `<p class="phrase-note">${esc(item.note)}</p>` : ''}
        ${item.word ? `
          <div class="phrase-word">
            <div>
              <p class="phrase-text" lang="${lang}">${esc(item.word.text)}</p>
              <p class="phrase-pinyin">${esc(item.word.pinyin)}</p>
              <p class="phrase-meaning">${esc(item.word.meaning)}</p>
            </div>
            ${audioButtons(item.word, item.word.text)}
          </div>` : ''}
      </div>
    </li>
  `).join('')
  document.querySelector('#letters-button').hidden = code !== 'hi'
  const tries = quizScores()[unit.id] || []
  lessonDone.href = `#/quiz/${index + 1}`
  const quizName = unit.test ? `the ${lvName(unit.level)} test` : 'the lesson quiz'
  const after = nextUnit(units(), index)
  lessonDone.innerHTML = tries.length ? `Retake ${quizName} ${icon('arrow')}` : `Take ${quizName} ${icon('arrow')}`
  document.querySelector('#lesson-quiz-score').textContent = tries.length
    ? `${completed[unit.id] ? 'Passed' : 'Not passed yet'} · best ${bestScore(unit.id)}% · last ${pct(tries[tries.length - 1])}% · ${tries.length} ${tries.length === 1 ? 'try' : 'tries'}`
    : !after ? `Pass ${quizName} with 80% or more to finish ${lvName(unit.level)}.` : `Pass ${quizName} with 80% or more to unlock ${after.test ? 'the level test' : after.level !== unit.level ? lvName(after.level) : 'the next lesson'}.`

  const prev = document.querySelector('#lesson-prev')
  prev.hidden = index === 0
  prev.href = `#/lesson/${index}`
  document.title = `${unit.title} · Learner as a Teacher`
}

// ---------------------------------------------------------------- level 2: patterns, conversations, sentence builder

const lessonPatterns = document.querySelector('#lesson-patterns')
const lessonDialogue = document.querySelector('#lesson-dialogue')
const lessonBuild = document.querySelector('#lesson-build')
const lessonTest = document.querySelector('#lesson-test')
let builderItems = [] // the items behind the Build the sentence cards on the open lesson page
let openUnit = null

function renderLessonParts(unit, lang) {
  openUnit = unit
  lessonDialogue.classList.remove('hide-meanings')
  const zh = lang === 'zh-CN'
  lessonPatterns.innerHTML = unit.patterns ? `
    <section class="pattern-box" aria-label="Patterns">
      <h3 class="lesson-part-title">The pattern${unit.patterns.length > 1 ? 's' : ''}</h3>
      <dl>${unit.patterns.map((p) => `<div><dt lang="${lang}">${esc(p.form)}</dt><dd lang="${lang}">${esc(p.explain)}</dd></div>`).join('')}</dl>
    </section>` : ''
  const d = unit.dialogue
  lessonDialogue.innerHTML = d ? `
    <section class="dialogue ${isReading(unit) ? 'reading' : ''}" aria-label="${isReading(unit) ? 'Reading' : 'Conversation'}">
      <div class="dialogue-head">
        <h3 class="lesson-part-title">${isReading(unit) ? `Read it: ${esc(d.speakers.A.name)}` : 'Conversation'}</h3>
        ${storyButtons(unit)}
        <button type="button" class="audio-button" data-dialogue-hide aria-pressed="false">${zh ? 'Hide English' : 'Hide meanings'}</button>
      </div>
      <ol class="dialogue-lines">${d.lines.map((line, i) => `
        <li class="dialogue-line speaker-${line.who === 'A' ? 'a' : 'b'}" data-line="${i}">
          <span class="dialogue-who">${esc(d.speakers[line.who].name)}</span>
          <div class="dialogue-words">
            <p class="phrase-text" lang="${lang}">${esc(line.text)}</p>
            ${line.pinyin ? `<p class="phrase-pinyin">${esc(line.pinyin)}</p>` : ''}
            <p class="phrase-meaning dialogue-meaning">${esc(line.meaning)}</p>
          </div>
          <span class="phrase-audio">
            <button type="button" class="audio-button" data-line-play="${i}" data-speed="normal" aria-label="Play this line">${icon('sound')} Play</button>
            <button type="button" class="audio-button speed-button" data-line-play="${i}" data-speed="0.5" aria-label="Play this line at half speed">0.5×</button>
          </span>
        </li>`).join('')}
      </ol>
    </section>` : ''
  document.querySelector('#phrase-list-title').hidden = !d
  lessonTest.hidden = !unit.test
  lessonTest.innerHTML = unit.test ? `
    <section class="test-cover">
      <h3 class="lesson-part-title">What the test covers</h3>
      <ol>${unit.covers.map((u) => `<li class="${completed[u.id] ? 'done' : ''}"><span>${esc(u.title)}</span><em>${completed[u.id] ? `Passed${bestScore(u.id) !== null ? ` · ${bestScore(u.id)}%` : ''}` : ''}</em></li>`).join('')}</ol>
      <p class="progress-note">15 questions: meanings, phrases, listening${zh ? ', tones' : ''}${unit.level > 1 ? ', building sentences and the conversations' : ''}.</p>
    </section>` : ''
  renderRoleplay(unit, lang)
  builderItems = unit.test ? [] : unit.items.filter((x) => x.tiles?.length > 1)
  lessonBuild.innerHTML = builderItems.length ? `
    <section class="build-practice" aria-label="Build the sentence">
      <h3 class="lesson-part-title">Build the sentence</h3>
      <p class="progress-note">Tap the words in the right order. Tap a word again to take it back.</p>
      ${builderItems.map((item, i) => builderHTML(item, i)).join('')}
    </section>` : ''
}

// a reading (one voice: a notice, an email) plays as "Play it"; a conversation as "Play conversation"
const isReading = (unit) => Object.keys(unit?.dialogue?.speakers || {}).length === 1
function storyButtons(unit) {
  return `<span class="phrase-audio story-play">
    <button type="button" class="audio-button" data-story-play data-speed="normal">${icon('sound')} ${isReading(unit) ? 'Play it' : 'Play conversation'}</button>
    <button type="button" class="audio-button speed-button" data-story-play data-speed="0.75">0.75×</button>
    <button type="button" class="audio-button speed-button" data-story-play data-speed="0.5">0.5×</button></span>`
}

// Plays conversation lines one after another, each in its speaker's voice; the line being spoken is highlighted.
function playDialogue(unit, speed = 'normal', button, only = null) {
  const d = unit?.dialogue
  if (!d) return
  const wasPlaying = button && button === playingButton
  stopAudio()
  if (wasPlaying) return // second press stops
  playingButton = button || null
  button?.classList.add('playing')
  const order = only === null ? d.lines.map((_, i) => i) : [only]
  let at = 0
  const step = () => {
    if (playingButton !== (button || null)) return
    document.querySelectorAll('.dialogue-line.speaking').forEach((el) => el.classList.remove('speaking'))
    if (at >= order.length) return stopAudio()
    const i = order[at++]
    const line = d.lines[i]
    const set = line.audio?.[d.speakers[line.who].voice] || line.audio?.[voiceGender]
    const url = set && (set[speed] || set.normal)
    if (!url) return step()
    document.querySelectorAll(`.dialogue-line[data-line="${i}"]`).forEach((el) => el.classList.add('speaking'))
    audioStatus.textContent = `${d.speakers[line.who].name}${speedName(speed)}: ${line.text}`
    player.src = url
    player.onended = () => setTimeout(step, 450)
    player.onerror = () => step()
    player.play().catch((err) => { if (err.name !== 'AbortError') step() })
  }
  step()
}

// ---------------------------------------------------------------- role-play with the tutor (level 3 and up)
// The small tutor model on this Mac plays a part (landlord, receptionist...). The lesson gives it the facts to keep
// to; the learner has a few goals, ticked off when their own message uses one of the goal's key words.

const lessonRoleplay = document.querySelector('#lesson-roleplay')
let roleplay = null

function renderRoleplay(unit, lang) {
  const rp = unit.roleplay
  roleplay = rp ? { rp, lang, log: [{ role: 'assistant', ...rp.opening }], done: new Set(), waiting: false } : null
  lessonRoleplay.innerHTML = rp ? `
    <section class="roleplay" aria-label="Role-play">
      <h3 class="lesson-part-title">Your turn: role-play</h3>
      <p class="roleplay-setup"><b>You:</b> ${esc(rp.you)} <b>The tutor plays:</b> ${esc(rp.tutor)}.</p>
      <ul class="roleplay-goals"></ul>
      <ol class="roleplay-log" aria-live="polite"></ol>
      <form class="roleplay-form">
        <input type="text" name="say" lang="${lang}" autocomplete="off" placeholder="${lang === 'zh-CN' ? '用中文回答… (type in Chinese characters)' : 'Type your answer…'}" aria-label="Your reply">
        <button type="submit" class="primary-button">Send</button>
      </form>
      <div class="roleplay-phrases"><span>Stuck? Tap a phrase:</span>${rp.phrases.map((t) => `<button type="button" class="tile" data-rp-phrase="${esc(t)}"><span lang="${lang}">${esc(t)}</span></button>`).join('')}</div>
      <div class="roleplay-foot">
        <button type="button" class="lesson-step" data-rp-restart>Start over</button>
        <p>The tutor is a small AI model running on this computer. It can make mistakes; the lesson above is checked, the tutor is not.</p>
      </div>
    </section>` : ''
  if (rp) drawRoleplay()
}

function drawRoleplay() {
  const { rp, lang, log, done, waiting } = roleplay
  lessonRoleplay.querySelector('.roleplay-goals').innerHTML = rp.goals.map((g, i) =>
    `<li class="${done.has(i) ? 'done' : ''}">${done.has(i) ? icon('check') : '<span class="goal-dot"></span>'}${esc(g.text)}</li>`).join('')
    + (done.size === rp.goals.length ? '<li class="roleplay-all">All goals done. Try it again with different words, or take the quiz.</li>' : '')
  lessonRoleplay.querySelector('.roleplay-log').innerHTML = log.map((m, i) => m.role === 'user'
    ? `<li class="rp-you"><p lang="${lang}">${esc(m.content)}</p></li>`
    : `<li class="rp-tutor"><span class="dialogue-who">${esc(rp.tutor)}</span>
        <div><p class="phrase-text" lang="${lang}">${esc(m.text)}</p>${m.pinyin ? `<p class="phrase-pinyin">${esc(m.pinyin)}</p>` : ''}${m.meaning ? `<p class="phrase-meaning">${esc(m.meaning)}</p>` : ''}${m.drift ? '<p class="phrase-note">The tutor slipped out of the language here. Press Start over if it keeps happening.</p>' : ''}</div>
        <span class="phrase-audio"><button type="button" class="audio-button" data-rp-play="${i}" data-speed="normal">${icon('sound')} Play</button><button type="button" class="audio-button speed-button" data-rp-play="${i}" data-speed="0.5">0.5×</button></span></li>`).join('')
    + (waiting ? `<li class="rp-tutor rp-waiting"><span class="dialogue-who">${esc(rp.tutor)}</span><p>…</p></li>` : '')
  const form = lessonRoleplay.querySelector('.roleplay-form')
  form.querySelector('button').disabled = waiting
}

async function sendRoleplay(text) {
  if (!roleplay || roleplay.waiting || !text.trim()) return
  logActivity('chats')
  const r = roleplay
  r.log.push({ role: 'user', content: text.trim() })
  const said = text.toLowerCase()
  r.rp.goals.forEach((g, i) => { if (g.hints.some((h) => said.includes(h.toLowerCase()))) r.done.add(i) })
  r.waiting = true
  drawRoleplay()
  try {
    if (API === null) throw new Error('no app server on the public site')
    const response = await fetch(`${API}/api/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: languages[currentLanguage].code, system: r.rp.system, max_tokens: 120, temperature: 0.2,
        messages: r.log.map((m) => ({ role: m.role, content: m.role === 'user' ? m.content : m.text })) }),
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || response.statusText)
    if (roleplay !== r) return // the learner left the lesson meanwhile
    const reply = data.reply.split('\n').filter(Boolean).slice(0, 3).join(' ')
    r.log.push({ role: 'assistant', text: reply, pinyin: data.pinyin, drift: data.in_language < 0.6 })
  } catch {
    if (roleplay !== r) return
    r.log.push({ role: 'assistant', text: API === null ? 'The tutor is not available right now. It is a small AI model that runs on your own computer, so it only works when you run the app yourself (see the GitHub page). Practise the phrases above out loud meanwhile.' : 'The tutor is not available right now. It needs the app server (scripts/serve.py) running on this computer.' })
  }
  r.waiting = false
  drawRoleplay()
  const last = r.log[r.log.length - 1]
  if (!last.drift && !last.text.startsWith('The tutor is not available')) play({ text: last.text, voice: r.rp.voice, button: lessonRoleplay.querySelector(`[data-rp-play="${r.log.length - 1}"]`) })
}

lessonRoleplay.addEventListener('submit', (event) => {
  event.preventDefault()
  const input = event.target.querySelector('input')
  sendRoleplay(input.value)
  input.value = ''
})
lessonRoleplay.addEventListener('click', (event) => {
  const phrase = event.target.closest('[data-rp-phrase]')
  if (phrase) {
    const input = lessonRoleplay.querySelector('.roleplay-form input')
    input.value = phrase.dataset.rpPhrase
    return input.focus()
  }
  const say = event.target.closest('[data-rp-play]')
  if (say) {
    const m = roleplay.log[Number(say.dataset.rpPlay)]
    const set = m.audio?.[roleplay.rp.voice]
    return play({ url: set && (set[say.dataset.speed] || set.normal), text: m.text, speed: say.dataset.speed, button: say, voice: roleplay.rp.voice })
  }
  if (event.target.closest('[data-rp-restart]')) {
    stopAudio()
    renderRoleplay(openUnit, roleplay.lang)
  }
})

// key: a number on the lesson page, 'quiz' in a quiz. Tiles start shuffled (never already in order).
function builderHTML(item, key, quiz = false) {
  const zh = Boolean(item.tiles[0].pinyin)
  let order = shuffle(item.tiles.map((_, i) => i))
  for (let n = 0; n < 5 && accepted(item).includes(order.map((i) => item.tiles[i].text).join(' ')); n++) order = shuffle(order)
  return `
    <div class="builder" data-builder="${key}">
      ${quiz ? '' : `<p class="builder-meaning">${esc(item.meaning)}</p>`}
      <div class="builder-answer" aria-label="Your sentence"><span class="builder-empty">Tap the words below</span></div>
      <div class="builder-bank">${order.map((i) => `
        <button type="button" class="tile" data-tile="${i}" data-word="${esc(item.tiles[i].text)}"><span ${zh ? 'lang="zh-CN"' : ''}>${esc(item.tiles[i].text)}</span>${zh ? `<small>${esc(item.tiles[i].pinyin)}</small>` : ''}</button>`).join('')}
      </div>
      ${quiz ? '' : `<div class="builder-actions">
        <button type="button" class="primary-button" data-build-check disabled>Check</button>
        <button type="button" class="lesson-step" data-build-reset>Start over</button>
      </div>
      <p class="builder-result" aria-live="polite"></p>`}
    </div>`
}

function moveTile(tile) {
  const box = tile.closest('.builder')
  const answer = box.querySelector('.builder-answer')
  const bank = box.querySelector('.builder-bank')
  ;(tile.parentElement === bank ? answer : bank).append(tile)
  answer.querySelector('.builder-empty').hidden = Boolean(answer.querySelector('[data-tile]'))
  return box
}
const builtAnswer = (box) => [...box.querySelectorAll('.builder-answer [data-tile]')].map((t) => t.dataset.word).join(' ')

lessonView.addEventListener('click', (event) => {
  const hide = event.target.closest('[data-dialogue-hide]')
  if (hide) {
    const on = hide.getAttribute('aria-pressed') !== 'true'
    hide.setAttribute('aria-pressed', String(on))
    lessonDialogue.classList.toggle('hide-meanings', on)
    hide.textContent = on ? (hide.textContent.includes('English') ? 'Show English' : 'Show meanings') : (hide.textContent.includes('English') ? 'Hide English' : 'Hide meanings')
    return
  }
  const story = event.target.closest('[data-story-play]')
  if (story) return playDialogue(openUnit, story.dataset.speed, story)
  const line = event.target.closest('[data-line-play]')
  if (line) return playDialogue(openUnit, line.dataset.speed, line, Number(line.dataset.linePlay))
  const box = event.target.closest('.builder')
  if (!box) return
  const item = builderItems[Number(box.dataset.builder)]
  const result = box.querySelector('.builder-result')
  const check = box.querySelector('[data-build-check]')
  const tile = event.target.closest('[data-tile]')
  if (tile && !box.classList.contains('checked')) {
    moveTile(tile)
    check.disabled = Boolean(box.querySelector('.builder-bank [data-tile]'))
    return
  }
  if (event.target.closest('[data-build-reset]')) {
    box.outerHTML = builderHTML(item, box.dataset.builder)
    return
  }
  if (event.target.closest('[data-build-check]')) {
    const ok = accepted(item).includes(builtAnswer(box))
    box.classList.add('checked', ok ? 'right' : 'wrong')
    check.disabled = true
    const lang = item.tiles[0].pinyin ? 'zh-CN' : 'en'
    result.innerHTML = ok
      ? `<b>Right.</b> <span lang="${lang}">${esc(item.text)}</span>`
      : `<b>Not quite.</b> The sentence is <span lang="${lang}">${esc(item.text)}</span>${item.pinyin ? ` <small>${esc(item.pinyin)}</small>` : ''}. Press Start over to try again.`
    playPhrase(item.text, null)
  }
})

// ---------------------------------------------------------------- language switching

async function updateLanguage(languageKey) {
  currentLanguage = languageKey
  answerRevealed = false
  stopAudio()

  const language = languages[currentLanguage]
  app.style.setProperty('--accent', language.accent)
  app.style.setProperty('--accent-soft', language.soft)
  document.querySelectorAll('[data-language-symbol]').forEach((element) => { element.textContent = language.symbol })
  localStorage.setItem('tandem-language', languageKey) // remembered on this device
  session = null
  renderLanguageOptions()

  await loadCurriculum(language.code)
  if (currentLanguage !== languageKey) return // switched again while loading
  const list = units()
  // the first unpassed lesson; a side track (the Shanghai trip) counts once it's started or set as the goal
  const wanted = (u) => !isSide(u) || list.some((x) => x.level === u.level && completed[x.id])
    || String(goals()?.targets?.[language.code]?.level) === String(u.level)
  activeLesson = list ? Math.max(0, list.findIndex((unit) => !completed[unit.id] && wanted(unit))) : 0
  renderLessons()
  route({ scroll: false })
}

// ---------------------------------------------------------------- writing practice (Mandarin)
// Hanzi Writer (MIT) draws the strokes and checks each one the learner draws; its stroke data comes from
// Make Me a Hanzi. Both load from the jsDelivr CDN the first time Write is pressed.

const HAN = /[\u4e00-\u9fff]/
const HANZI_WRITER_URL = 'https://cdn.jsdelivr.net/npm/hanzi-writer@3/dist/hanzi-writer.min.js'
const writeDialog = document.querySelector('#write-dialog')
const writeTarget = document.querySelector('#write-target')
const writeStep = document.querySelector('#write-step')
const writeDirection = document.querySelector('#write-direction')
const writeChars = document.querySelector('#write-chars')
const writeOutline = document.querySelector('#write-outline')
const writeNext = document.querySelector('#write-next')
const writeAgain = document.querySelector('#write-again')
const writeRepProgress = document.querySelector('#write-rep-progress')
let writer = null
let writing = { chars: [], index: 0, strokes: [], outline: true, reps: [] }
let writerScript = null

// ---- how many times to write each character before it counts as done: 3, 5 or 10, the learner's choice. The choice
// is kept on this device and shared by every script (Chinese characters, Devanagari letters). A try counts when it
// passes: a finished guided write, a free write at 70% or more, a Devanagari letter that passes the check.
const REPS_KEY = 'tandem-write-reps'
const REP_CHOICES = [3, 5, 10]
let repsTarget = REP_CHOICES.includes(Number(localStorage.getItem(REPS_KEY))) ? Number(localStorage.getItem(REPS_KEY)) : 3
let repTimer = null // the short pause before a guided write starts over
const repsDone = (count) => (count || 0) >= repsTarget
const repClass = (count) => repsDone(count) ? 'done' : count ? 'started' : ''

function renderRepProgress(el, count = 0) {
  const n = Math.min(count, repsTarget)
  const dots = Array.from({ length: repsTarget }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')
  const words = n >= repsTarget ? `Written ${repsTarget} times` : `${n} of ${repsTarget} written`
  el.innerHTML = `<span class="rep-dots" aria-hidden="true">${dots}</span><span>${words}</span>`
}
function markRepButtons() {
  document.querySelectorAll('[data-reps]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.reps) === repsTarget)))
}
markRepButtons()
document.querySelectorAll('[data-reps]').forEach((b) => b.addEventListener('click', () => {
  repsTarget = Number(b.dataset.reps)
  localStorage.setItem(REPS_KEY, String(repsTarget))
  markRepButtons()
  if (writeDialog.open) { refreshWriteReps(); continueWriteReps() }
  if (traceDialog.open) { refreshTraceReps(); continueTraceReps() }
}))

// a higher setting after a character was finished: carry straight on with the next write instead of stopping at Done
function continueWriteReps() {
  const count = writing.reps[writing.index] || 0
  if (!count || repsDone(count) || !writer) return
  if (writing.mode === 'guided' && writing.finished) { writer.hideCharacter(); startQuiz(`Time ${count + 1} of ${repsTarget}: `) }
  else if (writing.mode === 'free' && writing.checked && writing.passed) {
    writing.again = true
    writeAgain.hidden = false
    writeDirection.className = 'write-direction good'
    writeDirection.textContent = `${count} of ${repsTarget} so far. Write it again (just start writing).`
  }
}

// the dots, the tabs and which button comes next, after a try or a change of setting
function refreshWriteReps() {
  const count = writing.reps[writing.index] || 0
  renderRepProgress(writeRepProgress, count)
  renderWriteChars()
  if (repsDone(count)) writeAgain.hidden = true
  writeNext.hidden = !repsDone(count) || writing.index >= writing.chars.length - 1
}

function loadHanziWriter() {
  if (window.HanziWriter) return Promise.resolve()
  writerScript ||= new Promise((resolve, reject) => {
    const tag = document.createElement('script')
    tag.src = HANZI_WRITER_URL
    tag.onload = resolve
    tag.onerror = () => { writerScript = null; reject(new Error('offline')) }
    document.head.append(tag)
  })
  return writerScript
}

// Stroke data uses a 1024 box with y pointing up. Each stroke's centre line is simplified into straight legs and told
// as plain movements ("down, then a small flick left"), which is what a learner needs to copy it. Stroke names are left
// out on purpose: guessing 撇 vs 点 from geometry is error-prone, and a wrong name would teach something false.
function simplify(pts, eps) {
  if (pts.length < 3) return pts
  const [a, b] = [pts[0], pts[pts.length - 1]]
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  let worst = 0
  let index = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / len
    if (d > worst) { worst = d; index = i }
  }
  if (worst <= eps) return [a, b]
  return [...simplify(pts.slice(0, index + 1), eps).slice(0, -1), ...simplify(pts.slice(index), eps)]
}

function directionName(dx, dy) {
  const a = (Math.atan2(dy, dx) * 180) / Math.PI // screen angle, y down
  const fromFlat = Math.min(Math.abs(a), 180 - Math.abs(a))
  if (fromFlat < 15) return Math.abs(a) < 90 ? 'right' : 'left'
  if (fromFlat > 65) return a > 0 ? 'down' : 'up'
  return `${a > 0 ? 'down' : 'up'}-${Math.abs(a) < 90 ? 'right' : 'left'}`
}

function describeStroke(median) {
  const pts = median.map(([x, y]) => [x, 900 - y])
  const dist = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1])
  let total = 0
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i])
  const corners = simplify(pts, 0.12 * total)
  let legs = []
  for (let i = 1; i < corners.length; i++) {
    const [p, q] = [corners[i - 1], corners[i]]
    legs.push({ dir: directionName(q[0] - p[0], q[1] - p[1]), len: dist(p, q), from: p })
  }
  if (legs.length > 1 && legs[0].len < 0.22 * total) legs = legs.slice(1) // the brush touching down
  const merged = []
  for (const leg of legs) {
    const last = merged[merged.length - 1]
    if (last && last.dir === leg.dir) last.len += leg.len
    else merged.push({ ...leg })
  }
  const start = merged[0].from
  const flick = merged.length > 1 && merged[merged.length - 1].len < 0.2 * total ? merged.pop().dir : null
  const main = merged.filter((leg) => leg.len >= 0.12 * total)
  const parts = main.length ? main : merged
  let motion
  if (parts.length === 1 && !flick && dist(pts[0], pts[pts.length - 1]) < 230) {
    motion = parts[0].dir.includes('-') ? `a short dot, ${parts[0].dir}` : `a short stroke ${parts[0].dir}`
  } else {
    motion = parts.map((leg) => leg.dir).join(', then ')
    if (flick) motion += `, then a small flick ${flick}`
  }
  const [x, y] = start
  const row = y < 330 ? 'top' : y > 600 ? 'bottom' : 'middle'
  const col = x < 340 ? 'left' : x > 680 ? 'right' : ''
  const where = row === 'middle' && !col ? 'centre' : `${row}${col ? ` ${col}` : ''}`
  return { where, motion, text: `Start at the ${where}, move ${motion}.` }
}

// ---- stroke plan: one small picture per stroke, shown before writing
const strokePlan = document.querySelector('#stroke-plan')
const planTitle = document.querySelector('#stroke-plan-title')

function renderStrokePlan(data) {
  const n = data.strokes.length
  planTitle.textContent = `Stroke plan · ${n} stroke${n > 1 ? 's' : ''}. Read it, press Watch, then write.`
  strokePlan.innerHTML = data.strokes.map((_, i) => {
    const paths = data.strokes.map((d, k) =>
      `<path d="${d}" class="${k < i ? 'before' : k === i ? 'now' : 'after'}"/>`).join('')
    const m = data.medians[i]
    const line = m.map(([x, y]) => `${x},${y}`).join(' ')
    const [sx, sy] = m[0]
    return `
      <li class="plan-step" data-step="${i}">
        <svg viewBox="0 -124 1024 1024" aria-hidden="true">
          <g transform="translate(0, 776) scale(1, -1)">
            ${paths}
            <polyline points="${line}" class="route" marker-end="url(#plan-arrow)"/>
            <circle cx="${sx}" cy="${sy}" r="40" class="start"/>
          </g>
        </svg>
        <span class="plan-num">${i + 1}</span>
        <span class="plan-text">${esc(writing.strokes[i].motion)}</span>
      </li>`
  }).join('') + `
    <svg width="0" height="0" class="plan-defs" aria-hidden="true"><defs>
      <marker id="plan-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
        <path d="M0,0 L10,5 L0,10 z" fill="#fff"/>
      </marker></defs></svg>`
  // the screen-reader version: the same plan as sentences
  strokePlan.setAttribute('aria-label', writing.strokes.map((s, i) => `Stroke ${i + 1}: ${s.text}`).join(' '))
  markPlan(0)
}

function markPlan(current) {
  strokePlan.querySelectorAll('.plan-step').forEach((li, i) => {
    li.classList.toggle('done', i < current)
    li.classList.toggle('current', i === current)
  })
  strokePlan.querySelector('.plan-step.current')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
}

function showStrokeHelp(n, prefix = '', tone = '') {
  const total = writing.strokes.length
  if (!total) return
  writeStep.textContent = `Stroke ${Math.min(n + 1, total)} of ${total}`
  const s = writing.strokes[n]
  writeDirection.className = `write-direction ${tone}`
  const sentence = s?.text
  const text = sentence && prefix.endsWith(': ') ? sentence.charAt(0).toLowerCase() + sentence.slice(1) : sentence
  writeDirection.textContent = sentence ? `${prefix}${text}` : prefix
  markPlan(n)
}

function startQuiz(prefix = '') {
  clearTimeout(repTimer)
  writing.finished = false
  writer.quiz({
    showHintAfterMisses: 2,
    leniency: 1.2,
    onCorrectStroke: (d) => { if (d.strokesRemaining) showStrokeHelp(d.strokeNum + 1, 'Good. Next: ', 'good') },
    onMistake: (d) => showStrokeHelp(d.strokeNum,
      d.mistakesOnStroke >= 2 ? 'Follow the highlighted stroke. ' : 'Not quite. ', 'miss'),
    onComplete: (summary) => {
      const index = writing.index
      const char = writing.chars[index]
      const count = (writing.reps[index] || 0) + 1
      writing.reps[index] = count
      markPlan(writing.strokes.length)
      refreshWriteReps()
      const slips = summary.totalMistakes
        ? `with ${summary.totalMistakes} slip${summary.totalMistakes > 1 ? 's' : ''}` : 'with no mistakes'
      writeDirection.className = 'write-direction good'
      if (count < repsTarget) {
        // not there yet: a short pause to see it, then the same character again
        writeStep.textContent = `${count} of ${repsTarget} done`
        writeDirection.textContent = `You wrote ${char} ${slips}. Once more: ${repsTarget - count} to go.`
        repTimer = setTimeout(() => {
          if (writeDialog.open && writing.index === index && writing.mode === 'guided') {
            writer.hideCharacter()
            startQuiz(`Time ${count + 1} of ${repsTarget}: `)
          }
        }, 1400)
        return
      }
      writing.finished = true
      writeStep.textContent = 'Done'
      const last = index >= writing.chars.length - 1
      const allDone = writing.chars.every((_, i) => repsDone(writing.reps[i]))
      writeDirection.textContent = count === repsTarget
        ? `You wrote ${char} ${repsTarget} times. The last one ${slips}.${last && allDone ? ' Every character here is done.' : ''}`
        : `You wrote ${char} ${slips}. That makes ${count} times.`
    },
  })
  showStrokeHelp(0, prefix)
}

function renderWriteChars() {
  writeChars.innerHTML = writing.chars.length < 2 ? '' : writing.chars.map((c, i) => `
    <button type="button" role="tab" lang="zh-CN" data-index="${i}" aria-selected="${i === writing.index}" class="${repClass(writing.reps[i])}" title="${Math.min(writing.reps[i] || 0, repsTarget)} of ${repsTarget} written">${c}</button>
  `).join('')
}

async function showWriteChar(index) {
  writing.index = index
  const char = writing.chars[index]
  clearTimeout(repTimer)
  writing.again = false
  writeAgain.hidden = true
  strokePlan.innerHTML = ''
  planTitle.textContent = 'Stroke plan'
  refreshWriteReps()
  writer?.cancelQuiz()
  writeTarget.innerHTML = ''
  freeLayer.innerHTML = ''
  freeResults.hidden = true
  writeHistory.hidden = true
  writeStep.textContent = ''
  writeDirection.className = 'write-direction'
  writeDirection.textContent = 'Loading strokes…'
  try {
    await loadHanziWriter()
    const data = await window.HanziWriter.loadCharacterData(char)
    if (writing.chars[writing.index] !== char) return // moved on while loading
    writing.strokes = data.medians.map(describeStroke)
    writing.data = data
    renderStrokePlan(data)
    const size = writeTarget.getBoundingClientRect().width || 300
    writer = window.HanziWriter.create(writeTarget, char, {
      width: size, height: size, padding: 14,
      showCharacter: false, showOutline: writing.outline,
      strokeColor: '#242321', outlineColor: '#d8d5cf', highlightColor: '#b15342', drawingColor: '#b15342',
      drawingWidth: 18, strokeAnimationSpeed: 0.8, delayBetweenStrokes: 450,
      charDataLoader: (_c, done) => done(data),
    })
    writing.mode === 'free' ? startFree() : startQuiz()
  } catch {
    writeDirection.textContent = 'Writing practice needs an internet connection to load the stroke data. Please try again when you are online.'
  }
}

function openWriter(text, pinyin) {
  stopAudio()
  writing = { chars: [...text].filter((c) => HAN.test(c)), index: 0, strokes: [], outline: writing.outline, reps: [],
    mode: writing.mode || 'guided', user: [], checked: false, again: false, data: null }
  document.querySelector('#write-title').textContent = text.replace(/[。！？，]$/, '')
  document.querySelector('#write-pinyin').textContent = pinyin
  writeDialog.showModal()
  setMode(writing.mode)
  showWriteChar(0)
}

writeChars.addEventListener('click', (event) => {
  const b = event.target.closest('[data-index]')
  if (b) showWriteChar(Number(b.dataset.index))
})
writeNext.addEventListener('click', () => showWriteChar(writing.index + 1))
writeAgain.addEventListener('click', () => { if (writer) startFree() })
document.querySelector('#write-restart').addEventListener('click', () => showWriteChar(writing.index))
document.querySelector('#write-watch').addEventListener('click', () => {
  if (!writer) return
  clearTimeout(repTimer)
  writer.cancelQuiz()
  writeDirection.className = 'write-direction'
  writeDirection.textContent = 'Watch the order, then write it yourself.'
  writer.animateCharacter({ onComplete: () => { writer.hideCharacter(); startQuiz() } })
})
writeOutline.addEventListener('click', () => {
  writing.outline = !writing.outline
  writeOutline.setAttribute('aria-pressed', String(writing.outline))
  writeOutline.textContent = writing.outline ? 'Hide outline' : 'Show outline'
  writing.outline ? writer?.showOutline() : writer?.hideOutline()
})
document.querySelector('#write-close').addEventListener('click', () => writeDialog.close())
writeDialog.addEventListener('close', () => { clearTimeout(repTimer); writer?.cancelQuiz() })

// ---------------------------------------------------------------- writing practice (Hindi, Devanagari)
// There is no free stroke data for Devanagari like Make Me a Hanzi for Chinese, so the learner writes each akshara
// (a letter with its vowel sign) over the letter drawn in a Devanagari font, or from memory. The check compares
// pixels: how much of the letter the ink covers, and how much of the ink stays on the letter.
const DEVA = /[ऀ-ॿ]/
const DCONS = '[क-हक़-य़]़?'
const AKSHARA = new RegExp(`(?:${DCONS}्)*${DCONS}(?:्|[ऺ-ौॎॏॕ-ॗॢॣ])?[ऀ-ः]?|[ऄ-औॠॡॲ-ॷ][ऀ-ः]?`, 'g')
// romanization in the lessons' own style: ā ī ū for long vowels, ṭ ḍ ṇ for the curled-back sounds
const D_VOWEL = { 'अ': 'a', 'आ': 'ā', 'इ': 'i', 'ई': 'ī', 'उ': 'u', 'ऊ': 'ū', 'ऋ': 'ṛi', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'ŏ', 'ऍ': 'e' }
const D_SIGN = { 'ा': 'ā', 'ि': 'i', 'ी': 'ī', 'ु': 'u', 'ू': 'ū', 'ृ': 'ṛi', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'ŏ', 'ॅ': 'e' }
const D_CONS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ṅ', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ñ',
  'ट': 'ṭ', 'ठ': 'ṭh', 'ड': 'ḍ', 'ढ': 'ḍh', 'ण': 'ṇ', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'ṣh', 'स': 's', 'ह': 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'ġ', 'ज़': 'z', 'ड़': 'ṛ', 'ढ़': 'ṛh', 'फ़': 'f', 'य़': 'y',
}
function romanAkshara(ak) {
  const c = [...ak.normalize('NFC')] // NFC splits क़ into क + nukta
  let out = ''
  for (let i = 0; i < c.length;) {
    const nukta = c[i + 1] === '़' ? D_CONS[c[i] + '़'] : undefined
    if (nukta !== undefined || D_CONS[c[i]]) {
      out += nukta ?? D_CONS[c[i]]
      i += nukta !== undefined ? 2 : 1
      if (c[i] === '्') i += 1 // virama: no vowel, joins the next letter
      else if (D_SIGN[c[i]]) out += D_SIGN[c[i++]]
      else out += 'a'
    } else {
      if (D_VOWEL[c[i]]) out += D_VOWEL[c[i]]
      else if (c[i] === 'ं' || c[i] === 'ँ') out += 'n'
      else if (c[i] === 'ः') out += 'h'
      i += 1
    }
  }
  return out
}
const DEVANAGARI_SETS = [
  { name: 'Vowels', letters: 'अ आ इ ई उ ऊ ए ऐ ओ औ' },
  { name: 'Consonants', letters: 'क ख ग घ च छ ज झ ट ठ ड ढ ण त थ द ध न प फ ब भ म य र ल व श ष स ह' },
  { name: 'Vowel signs', letters: 'क का कि की कु कू के कै को कौ कं' },
]
const DEVA_FONT = '"Kohinoor Devanagari", "Noto Sans Devanagari", "Nirmala UI", "Mangal", "Devanagari Sangam MN", sans-serif'
const traceDialog = document.querySelector('#trace-dialog')
const traceGuide = document.querySelector('#trace-guide')
const traceInk = document.querySelector('#trace-ink')
const traceChars = document.querySelector('#trace-chars')
const traceDirection = document.querySelector('#trace-direction')
const traceNext = document.querySelector('#trace-next')
const traceAgain = document.querySelector('#trace-again')
const traceRepProgress = document.querySelector('#trace-rep-progress')
let tracing = { items: [], index: 0, mode: 'trace', strokes: [], reps: [], checked: false, again: false }

function refreshTraceReps() {
  const count = tracing.reps[tracing.index] || 0
  renderRepProgress(traceRepProgress, count)
  renderTraceChars()
  if (repsDone(count)) { tracing.again = false; traceAgain.hidden = true }
  traceNext.hidden = !repsDone(count)
}
function continueTraceReps() {
  const count = tracing.reps[tracing.index] || 0
  if (count && !repsDone(count) && tracing.checked && tracing.passed) {
    tracing.again = true
    traceAgain.hidden = false
    traceDirection.className = 'write-direction good'
    traceDirection.textContent = `${count} of ${repsTarget} so far. Write it again (just start writing).`
  }
}

function padSize() { return traceInk.getBoundingClientRect().width || 300 }
function fitCanvas(canvas) {
  const size = padSize(), r = window.devicePixelRatio || 1
  canvas.width = canvas.height = Math.round(size * r)
  const ctx = canvas.getContext('2d')
  ctx.setTransform(r, 0, 0, r, 0, 0)
  return ctx
}
// the font size and position that put the letter in the middle of the pad, filling most of it
function glyphLayout(ctx, ak, size) {
  const measure = (fs) => { ctx.font = `${fs}px ${DEVA_FONT}`; return ctx.measureText(ak) }
  let fs = size * 0.62
  let m = measure(fs)
  const w0 = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h0 = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
  fs *= Math.min(1.25, (size * 0.74) / Math.max(w0, 1), (size * 0.7) / Math.max(h0, 1))
  m = measure(fs)
  const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
  return { font: `${fs}px ${DEVA_FONT}`, x: (size - w) / 2 + m.actualBoundingBoxLeft, y: (size - h) / 2 + m.actualBoundingBoxAscent }
}
const inkWidth = (size) => size * 0.045
function drawStrokes(ctx, strokes, width, color = '#242321') {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = width; ctx.strokeStyle = color; ctx.fillStyle = color
  for (const pts of strokes) {
    if (pts.length === 1) { ctx.beginPath(); ctx.arc(pts[0][0], pts[0][1], width / 2, 0, Math.PI * 2); ctx.fill(); continue }
    ctx.beginPath(); ctx.moveTo(...pts[0]); pts.slice(1).forEach((p) => ctx.lineTo(...p)); ctx.stroke()
  }
}

function drawGuide(missed = null) {
  const ak = tracing.items[tracing.index].ak
  const size = padSize(), ctx = fitCanvas(traceGuide)
  const lay = glyphLayout(ctx, ak, size)
  if (tracing.mode === 'trace' || tracing.checked) {
    ctx.font = lay.font; ctx.fillStyle = '#dcd9d3'; ctx.fillText(ak, lay.x, lay.y)
  }
  if (missed) ctx.drawImage(missed, 0, 0, size, size) // the parts of the letter the ink did not reach, in red
}
function drawInk() {
  const ctx = fitCanvas(traceInk)
  drawStrokes(ctx, tracing.strokes, inkWidth(padSize()))
}

function renderTraceChars() {
  traceChars.innerHTML = tracing.items.map((x, i) => `
    <button type="button" role="tab" lang="hi" data-index="${i}" aria-selected="${i === tracing.index}" class="${repClass(tracing.reps[i])}" title="${Math.min(tracing.reps[i] || 0, repsTarget)} of ${repsTarget} written">${esc(x.ak)}<span class="trace-chars-roman">${esc(x.roman)}</span></button>`).join('')
}
function showTraceChar(index) {
  tracing.index = index
  tracing.strokes = []
  tracing.checked = false
  tracing.again = false
  tracing.passed = false
  traceAgain.hidden = true
  const x = tracing.items[index]
  refreshTraceReps()
  document.querySelector('#trace-sound').innerHTML = `<strong lang="hi">${esc(x.ak)}</strong> sounds like <strong>${esc(x.roman)}</strong>`
  document.querySelector('#trace-step').textContent = `Letter ${index + 1} of ${tracing.items.length}`
  const count = tracing.reps[index] || 0
  traceDirection.className = 'write-direction'
  traceDirection.textContent = (count && count < repsTarget ? `Time ${count + 1} of ${repsTarget}. ` : '') + (tracing.mode === 'trace'
    ? 'Write over the grey letter: the body first, the line along the top last. Then press Check my writing.'
    : 'Write the letter from memory, the line along the top last. Then press Check my writing.')
  drawGuide(); drawInk()
}

function setTraceMode(mode) {
  tracing.mode = mode
  document.querySelectorAll('[data-trace-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.traceMode === mode)))
  if (tracing.items.length) showTraceChar(tracing.index)
}

function useTraceItems(text) {
  tracing.items = (text.match(AKSHARA) || []).map((ak) => ({ ak, roman: romanAkshara(ak) }))
  tracing.reps = []
  tracing.index = 0
}

// text: a phrase from a lesson, or null for the letter groups
function openTracer(text, roman) {
  stopAudio()
  const sets = document.querySelector('#trace-sets')
  sets.hidden = text !== null
  if (text === null) {
    sets.innerHTML = DEVANAGARI_SETS.map((g, i) => `<button type="button" data-trace-set="${i}" aria-pressed="${i === 0}">${esc(g.name)}</button>`).join('')
    document.querySelector('#trace-title').textContent = 'देवनागरी'
    document.querySelector('#trace-roman').textContent = 'devanāgarī · the Hindi alphabet'
    useTraceItems(DEVANAGARI_SETS[0].letters)
  } else {
    document.querySelector('#trace-title').textContent = text.replace(/[।?!.,]+$/, '')
    document.querySelector('#trace-roman').textContent = roman
    useTraceItems(text)
  }
  traceDialog.showModal()
  setTraceMode(tracing.mode)
}

document.querySelector('#trace-sets').addEventListener('click', (event) => {
  const b = event.target.closest('[data-trace-set]')
  if (!b) return
  document.querySelectorAll('[data-trace-set]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)))
  useTraceItems(DEVANAGARI_SETS[Number(b.dataset.traceSet)].letters)
  showTraceChar(0)
})
traceChars.addEventListener('click', (event) => {
  const b = event.target.closest('[data-index]')
  if (b) showTraceChar(Number(b.dataset.index))
})
document.querySelectorAll('[data-trace-mode]').forEach((b) => b.addEventListener('click', () => setTraceMode(b.dataset.traceMode)))
document.querySelector('#trace-clear').addEventListener('click', () => showTraceChar(tracing.index))
document.querySelector('#trace-undo').addEventListener('click', () => {
  tracing.strokes.pop()
  if (tracing.checked) { tracing.checked = false; drawGuide() }
  drawInk()
})
traceNext.addEventListener('click', () => showTraceChar((tracing.index + 1) % tracing.items.length))
traceAgain.addEventListener('click', () => showTraceChar(tracing.index))
document.querySelector('#trace-play').addEventListener('click', (event) => play({ text: tracing.items[tracing.index].ak, button: event.currentTarget }))
document.querySelector('#trace-close').addEventListener('click', () => traceDialog.close())
document.querySelector('#letters-button').addEventListener('click', () => openTracer(null, ''))

let tracePointer = null
const tracePoint = (event) => { const r = traceInk.getBoundingClientRect(); return [event.clientX - r.left, event.clientY - r.top] }
traceInk.addEventListener('pointerdown', (event) => {
  event.preventDefault()
  try { traceInk.setPointerCapture(event.pointerId) } catch { /* keep drawing without capture */ }
  tracePointer = event.pointerId
  if (tracing.checked && tracing.again) showTraceChar(tracing.index) // after a try that counted, a fresh pad
  if (tracing.checked) { tracing.checked = false; drawGuide() }
  tracing.strokes.push([tracePoint(event)])
  drawInk()
})
traceInk.addEventListener('pointermove', (event) => {
  if (event.pointerId !== tracePointer) return
  tracing.strokes.at(-1).push(tracePoint(event))
  drawInk()
})
const endTrace = (event) => { if (event.pointerId === tracePointer) tracePointer = null }
traceInk.addEventListener('pointerup', endTrace)
traceInk.addEventListener('pointercancel', endTrace)

document.querySelector('#trace-check').addEventListener('click', () => {
  if (!tracing.strokes.length) {
    traceDirection.className = 'write-direction miss'
    traceDirection.textContent = 'Write the letter first, then check it.'
    return
  }
  const ak = tracing.items[tracing.index].ak
  const N = 160, size = padSize(), k = N / size
  const layer = (draw) => {
    const c = document.createElement('canvas'); c.width = c.height = N
    const ctx = c.getContext('2d'); ctx.scale(k, k); draw(ctx)
    return ctx.getImageData(0, 0, N, N).data
  }
  const lay = glyphLayout(document.createElement('canvas').getContext('2d'), ak, size)
  const glyph = layer((ctx) => { ctx.font = lay.font; ctx.fillText(ak, lay.x, lay.y) })
  const zone = layer((ctx) => { ctx.font = lay.font; ctx.lineWidth = size * 0.08; ctx.lineJoin = 'round'; ctx.strokeText(ak, lay.x, lay.y); ctx.fillText(ak, lay.x, lay.y) })
  const reach = layer((ctx) => drawStrokes(ctx, tracing.strokes, size * 0.11))
  const ink = layer((ctx) => drawStrokes(ctx, tracing.strokes, inkWidth(size)))
  const missed = document.createElement('canvas'); missed.width = missed.height = N
  const mctx = missed.getContext('2d'), img = mctx.createImageData(N, N)
  let letter = 0, covered = 0, inked = 0, onLetter = 0
  for (let p = 3; p < glyph.length; p += 4) {
    if (glyph[p] > 110) {
      letter += 1
      if (reach[p] > 0) covered += 1
      else { img.data[p - 3] = 177; img.data[p - 2] = 83; img.data[p - 1] = 66; img.data[p] = 230 }
    }
    if (ink[p] > 110) { inked += 1; if (zone[p] > 0) onLetter += 1 }
  }
  mctx.putImageData(img, 0, 0)
  const cover = covered / Math.max(letter, 1), on = onLetter / Math.max(inked, 1)
  const pct = (x) => `${Math.round(x * 100)}%`
  tracing.checked = true
  drawGuide(missed)
  const numbers = `Your ink covers ${pct(cover)} of the letter, and ${pct(on)} of it is on the letter.`
  tracing.passed = cover >= 0.75 && on >= 0.75
  if (cover >= 0.75 && on >= 0.75) {
    const count = (tracing.reps[tracing.index] || 0) + 1
    tracing.reps[tracing.index] = count
    tracing.again = count < repsTarget
    refreshTraceReps()
    traceAgain.hidden = !tracing.again
    traceDirection.className = 'write-direction good'
    traceDirection.textContent = tracing.again
      ? `Well written: that counts, ${count} of ${repsTarget}. ${numbers} Now write it again (just start writing).`
      : `Well written. ${count === repsTarget ? `That's ${repsTarget} times.` : `That makes ${count} times.`} ${numbers}`
  } else {
    traceDirection.className = cover >= 0.5 && on >= 0.6 ? 'write-direction' : 'write-direction miss'
    traceDirection.textContent = `${cover >= 0.5 && on >= 0.6 ? 'Close.' : 'Not yet.'} ${numbers} The red parts are what you missed. This try doesn't count yet. Press Start again to try once more.`
  }
})

// ---------------------------------------------------------------- free writing: write it all, then compare
// The learner's strokes are kept in the same 1024-unit space as the stroke data, then each one is compared with the
// stroke it should be: how far it runs from the model's centre line (shape and position), whether it goes the right
// way, and whether it is the right stroke at that point (order).
const freeLayer = document.querySelector('#free-layer')
const freeResults = document.querySelector('#free-results')
const SVG_NS = 'http://www.w3.org/2000/svg'
let drawingNow = null

function setMode(mode) {
  writing.mode = mode
  clearTimeout(repTimer)
  writing.again = false
  writeAgain.hidden = true
  document.querySelectorAll('[data-mode-switch]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modeSwitch === mode)))
  document.querySelectorAll('.write-actions [data-mode]').forEach((b) => { b.hidden = b.dataset.mode !== mode })
  if (!writer) return
  if (mode === 'free') startFree()
  else { freeLayer.setAttribute('hidden', ''); freeResults.hidden = true; writeHistory.hidden = true; showPlan(); writing.outline ? writer.showOutline() : writer.hideOutline(); startQuiz() }
}

function showPlan() {
  const plan = document.querySelector('.stroke-plan')
  plan.hidden = false
  plan.style.visibility = ''
}

function startFree(keepPlace = false) {
  writer.cancelQuiz()
  writer.hideCharacter()
  writing.outline ? writer.showOutline() : writer.hideOutline()
  writing.user = []
  writing.checked = false
  writing.again = false
  writing.passed = false
  writeAgain.hidden = true
  freeResults.hidden = true
  // from memory: the plan comes back after checking. Started by touching the pad, the plan keeps its space so the
  // pad does not jump under the finger
  const plan = document.querySelector('.stroke-plan')
  plan.hidden = !keepPlace
  plan.style.visibility = keepPlace ? 'hidden' : ''
  const size = writeTarget.getBoundingClientRect().width || 300
  const pad = 14 / ((size - 28) / 1024) // Hanzi Writer's 14px padding, in stroke-data units
  freeLayer.setAttribute('viewBox', `${-pad} ${-124 - pad} ${1024 + 2 * pad} ${1024 + 2 * pad}`)
  freeLayer.innerHTML = '<g class="ref" transform="translate(0, 776) scale(1, -1)"></g><g class="user" transform="translate(0, 776) scale(1, -1)"></g><g class="labels"></g>'
  freeLayer.removeAttribute('hidden') // SVG elements have no .hidden property
  const n = writing.data.strokes.length
  writeStep.textContent = `Free write · ${n} stroke${n > 1 ? 's' : ''}`
  writeDirection.className = 'write-direction'
  const count = writing.reps[writing.index] || 0
  writeDirection.textContent = `${count && count < repsTarget ? `Time ${count + 1} of ${repsTarget}. ` : ''}Write the whole character from memory, in order. Then press Check my writing.`
  document.querySelector('#free-check').disabled = false
  renderHistory(false)
}

function toStrokeSpace(event) {
  const pt = freeLayer.createSVGPoint()
  pt.x = event.clientX
  pt.y = event.clientY
  const v = pt.matrixTransform(freeLayer.getScreenCTM().inverse())
  return [v.x, 776 - v.y]
}

freeLayer.addEventListener('pointerdown', (event) => {
  if (writing.checked && writing.again) startFree(true) // after a try that counted, writing again clears the pad by itself
  if (writing.checked) return
  event.preventDefault()
  try { freeLayer.setPointerCapture(event.pointerId) } catch { /* keep drawing without capture */ }
  const line = document.createElementNS(SVG_NS, 'polyline')
  line.setAttribute('class', 'mine drawing')
  freeLayer.querySelector('.user').append(line)
  drawingNow = { line, points: [toStrokeSpace(event)] }
})
freeLayer.addEventListener('pointermove', (event) => {
  if (!drawingNow) return
  const p = toStrokeSpace(event)
  const last = drawingNow.points[drawingNow.points.length - 1]
  if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 6) return
  drawingNow.points.push(p)
  drawingNow.line.setAttribute('points', drawingNow.points.map((q) => q.join(',')).join(' '))
})
function endFreeStroke() {
  if (!drawingNow) return
  const { line, points } = drawingNow
  drawingNow = null
  if (points.length < 2) { line.remove(); return }
  line.setAttribute('class', 'mine')
  writing.user.push(points)
  const n = writing.data.strokes.length
  writeStep.textContent = `Free write · ${writing.user.length} of ${n} stroke${n > 1 ? 's' : ''} drawn`
}
freeLayer.addEventListener('pointerup', endFreeStroke)
freeLayer.addEventListener('pointercancel', endFreeStroke)

function resample(points, n = 16) {
  const d = [0]
  for (let i = 1; i < points.length; i++) d.push(d[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
  const total = d[d.length - 1] || 1
  const out = []
  let j = 0
  for (let k = 0; k < n; k++) {
    const t = (total * k) / (n - 1)
    while (j < d.length - 2 && d[j + 1] < t) j++
    const u = (t - d[j]) / ((d[j + 1] - d[j]) || 1)
    out.push([points[j][0] + (points[j + 1][0] - points[j][0]) * u, points[j][1] + (points[j + 1][1] - points[j][1]) * u])
  }
  return out
}

function meanGap(a, b) {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1])
  return sum / a.length
}

const shapeScore = (gap) => Math.max(0, Math.min(100, Math.round(100 - (gap - 40) * 0.5)))

function compareWriting(user, medians) {
  const refs = medians.map((m) => resample(m))
  const mine = user.map((u) => resample(u))
  const gap = (u, r) => meanGap(mine[u], refs[r])
  const gapBack = (u, r) => meanGap(mine[u], [...refs[r]].reverse())
  const strokes = mine.map((_, u) => {
    if (u >= refs.length) return { extra: true }
    // which model stroke does this look most like, either way round?
    let best = 0
    let bestGap = Infinity
    refs.forEach((_, r) => { const g = Math.min(gap(u, r), gapBack(u, r)); if (g < bestGap) { bestGap = g; best = r } })
    const here = u < refs.length ? Math.min(gap(u, u), gapBack(u, u)) : Infinity
    const wrongOrder = best !== u && bestGap < 0.7 * here
    const target = wrongOrder ? best : u
    if (target >= refs.length) return { extra: true }
    const forward = gap(u, target)
    const backward = gapBack(u, target)
    return { target, wrongOrder, backwards: backward < 0.7 * forward && forward > 80, score: shapeScore(Math.min(forward, backward)) }
  })
  const scored = strokes.filter((s) => !s.extra)
  const covered = new Set(scored.map((s) => s.target))
  const missing = refs.map((_, r) => r).filter((r) => !covered.has(r))
  const extra = strokes.filter((s) => s.extra).length
  const accuracy = Math.max(0, Math.round(scored.reduce((a, s) => a + s.score, 0) / refs.length) - 5 * extra)
  return {
    strokes, missing, extra, accuracy,
    order: scored.filter((s) => !s.wrongOrder).length,
    direction: scored.filter((s) => !s.backwards).length,
    total: refs.length,
  }
}

function checkFree() {
  if (!writing.user.length) {
    writeDirection.className = 'write-direction miss'
    writeDirection.textContent = 'Write the character first, then press Check my writing.'
    return
  }
  writing.checked = true
  document.querySelector('#free-check').disabled = true
  const data = writing.data
  const result = compareWriting(writing.user, data.medians)
  // the model character underneath, the learner's strokes on top in colour, numbered where each one started
  freeLayer.querySelector('.ref').innerHTML = data.strokes.map((d) => `<path d="${d}"/>`).join('')
  const lines = freeLayer.querySelectorAll('.user polyline')
  const labels = []
  const tones = result.strokes.map((s) => s.extra ? 'off' : s.score >= 75 && !s.wrongOrder && !s.backwards ? 'good' : s.score >= 50 ? 'ok' : 'off')
  result.strokes.forEach((s, i) => {
    const tone = tones[i]
    lines[i].setAttribute('class', `mine ${tone}`)
    const [x, y] = writing.user[i][0]
    labels.push(`<circle cx="${x}" cy="${776 - y}" r="34" class="label-dot ${tone}"/><text x="${x}" y="${776 - y}" class="label">${i + 1}</text>`)
  })
  freeLayer.querySelector('.labels').innerHTML = labels.join('')
  writer.hideOutline()

  const notes = []
  result.strokes.forEach((s, i) => {
    if (s.extra) return notes.push(`<li class="off"><b>Stroke ${i + 1}</b>: an extra stroke. The character has ${result.total}.</li>`)
    const issues = []
    if (s.wrongOrder) issues.push(`this is stroke ${s.target + 1} of the character, so it came too ${s.target > i ? 'early' : 'late'}`)
    if (s.backwards) issues.push(`drawn backwards. ${writing.strokes[s.target].text}`)
    if (!issues.length && s.score < 75) issues.push(`the shape or position is off. ${writing.strokes[s.target].text}`)
    const tone = s.score >= 75 && !issues.length ? 'good' : s.score >= 50 ? 'ok' : 'off'
    notes.push(`<li class="${tone}"><b>Stroke ${i + 1}</b> · ${s.score}%${issues.length ? `: ${issues.join('; ')}` : ''}</li>`)
  })
  result.missing.forEach((r) => notes.push(`<li class="off"><b>Missing stroke ${r + 1}</b>: ${writing.strokes[r].text}</li>`))
  const verdict = result.accuracy >= 85 ? 'Excellent' : result.accuracy >= 70 ? 'Good' : result.accuracy >= 50 ? 'Getting there' : 'Keep practising'
  freeResults.innerHTML = `
    <div class="free-score">
      <p><strong>${result.accuracy}%</strong><span>accuracy</span></p>
      <p><strong>${result.order}/${result.total}</strong><span>order</span></p>
      <p><strong>${result.direction}/${result.total}</strong><span>direction</span></p>
      <p><strong>${writing.user.length}/${result.total}</strong><span>strokes</span></p>
    </div>
    <p class="free-key"><span class="good"></span> close <span class="ok"></span> a bit off <span class="off"></span> needs work · grey = the model character</p>
    <ul class="free-notes">${notes.join('')}</ul>`
  freeResults.hidden = false
  writeStep.textContent = 'Your writing vs the model'
  writeDirection.className = `write-direction ${result.accuracy >= 70 ? 'good' : 'miss'}`
  showPlan()
  markPlan(-1)
  writing.passed = result.accuracy >= 70
  if (result.accuracy >= 70) {
    const count = (writing.reps[writing.index] || 0) + 1
    writing.reps[writing.index] = count
    writing.again = count < repsTarget
    refreshWriteReps()
    writeAgain.hidden = !writing.again
    writeDirection.textContent = writing.again
      ? `${verdict}: that counts, ${count} of ${repsTarget}. Compare your strokes with the grey character, then write it again (just start writing).`
      : `${verdict}. You have written it ${count === repsTarget ? `${repsTarget} times` : `${count} times`}. Compare your strokes with the grey character.`
  } else {
    writeDirection.textContent = `${verdict}. This try doesn't count yet (it needs 70%). Compare your strokes with the grey character, then press Start again.`
  }
  const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ' ')
  saveAttempt(writing.chars[writing.index], {
    t: Date.now(), acc: result.accuracy, order: result.order, dir: result.direction, total: result.total, tones,
    notes: notes.map((n) => [/class="(\w+)"/.exec(n)[1], plain(n)]),
    user: writing.user.map((st) => st.map(([x, y]) => [Math.round(x), Math.round(y)])),
  })
  renderHistory(true)
}

document.querySelectorAll('[data-mode-switch]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.modeSwitch)))
document.querySelector('#free-check').addEventListener('click', checkFree)
document.querySelector('#free-undo').addEventListener('click', () => {
  if (writing.checked || !writing.user.length) return
  writing.user.pop()
  freeLayer.querySelector('.user polyline:last-of-type')?.remove()
  const n = writing.data.strokes.length
  writeStep.textContent = `Free write · ${writing.user.length} of ${n} stroke${n > 1 ? 's' : ''} drawn`
})

// ---------------------------------------------------------------- writing record: past scores, PNG and PDF downloads
// Every checked free write is kept in this browser (localStorage), drawing included, so the learner can see how they
// are improving and save their work. Nothing leaves the device.
const HISTORY_KEY = 'tandem-writing-history'
const HISTORY_PER_CHAR = 30
const writeHistory = document.querySelector('#write-history')
const TONE_COLOR = { good: '#3f6b45', ok: '#c08a1e', off: '#b15342' }
const CJK_FONT = "'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', sans-serif"
const charDataCache = new Map()

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '{}') } catch { return {} }
}

function saveAttempt(char, attempt) {
  logActivity('chars')
  const all = loadHistory()
  all[char] = [...(all[char] || []), attempt].slice(-HISTORY_PER_CHAR)
  for (;;) {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(all)); return } catch {
      // storage full: drop the oldest drawing (its score stays)
      const oldest = Object.values(all).flat().filter((a) => a.user).sort((a, b) => a.t - b.t)[0]
      if (!oldest) return
      delete oldest.user
    }
  }
}

const shortDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const longDate = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })

function renderHistory(justChecked) {
  const char = writing.chars[writing.index]
  const list = loadHistory()[char] || []
  if (writing.mode !== 'free' || !list.length) { writeHistory.hidden = true; return }
  const last = list[list.length - 1]
  const best = Math.max(...list.map((a) => a.acc))
  let change = ''
  if (justChecked && list.length > 1) {
    const d = last.acc - list[list.length - 2].acc
    change = d > 0 ? ` <span class="up">Up ${d} points on your last try.</span>` : d < 0 ? ` <span class="down">Down ${-d} points on your last try.</span>` : ' Same as your last try.'
  }
  const tries = `${list.length} ${list.length === 1 ? 'try' : 'tries'}`
  document.querySelector('#write-history-title').textContent = `Your record for ${char}`
  document.querySelector('#history-summary').innerHTML = justChecked
    ? `${tries} · best ${best}% · first ${list[0].acc}%.${change}`
    : `${tries} so far · best ${best}% · last time ${last.acc}% (${shortDate(last.t)}).`
  const shown = list.slice(-12)
  const chart = document.querySelector('#history-chart')
  chart.setAttribute('aria-label', `Accuracy of your last ${shown.length} tries: ${shown.map((a) => a.acc + '%').join(', ')}`)
  chart.innerHTML = '<div class="goal"><span>70% done</span></div>' + shown.map((a, i) => {
    const latest = i === shown.length - 1
    const label = latest || a.acc === best ? `<b>${a.acc}%</b>` : ''
    return `<div class="history-bar${latest ? ' latest' : ''}" style="--h:${a.acc / 100}" title="${longDate(a.t)}: ${a.acc}%, order ${a.order}/${a.total}, direction ${a.dir}/${a.total}">${label}<i></i><small>${shortDate(a.t)}</small></div>`
  }).join('')
  document.querySelector('#save-png').hidden = !(justChecked && last.user)
  writeHistory.hidden = false
}

async function charData(char) {
  if (writing.data && writing.chars[writing.index] === char) return writing.data
  if (!charDataCache.has(char)) {
    await loadHanziWriter()
    charDataCache.set(char, await window.HanziWriter.loadCharacterData(char))
  }
  return charDataCache.get(char)
}

// one attempt: grid, grey model character, the learner's strokes in colour, numbered where each began
function drawAttempt(ctx, x, y, size, attempt, data) {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, size, size)
  ctx.strokeStyle = '#e2c9c3'
  ctx.lineWidth = Math.max(1, size / 300)
  ctx.setLineDash([size / 60, size / 60])
  ;[[0, size / 2, size, size / 2], [size / 2, 0, size / 2, size], [0, 0, size, size], [size, 0, 0, size]].forEach(([a, b, c, d]) => {
    ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke()
  })
  ctx.setLineDash([])
  ctx.strokeStyle = '#b7b4ae'
  ctx.strokeRect(0, 0, size, size)
  const pad = size * 0.05
  const s = (size - 2 * pad) / 1024
  ctx.translate(pad, pad + 900 * s)
  ctx.scale(s, -s) // stroke data is y-up
  ctx.fillStyle = '#dcd9d3'
  data.strokes.forEach((d) => ctx.fill(new Path2D(d)))
  if (attempt.user) {
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 44
    ctx.globalAlpha = 0.85
    attempt.user.forEach((pts, i) => {
      ctx.strokeStyle = TONE_COLOR[attempt.tones[i]] || '#242321'
      ctx.beginPath()
      pts.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
      ctx.stroke()
    })
    ctx.globalAlpha = 1
    attempt.user.forEach((pts, i) => {
      const [px, py] = pts[0]
      ctx.save()
      ctx.translate(px, py)
      ctx.scale(1, -1)
      ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2)
      ctx.fillStyle = TONE_COLOR[attempt.tones[i]] || '#242321'
      ctx.fill(); ctx.lineWidth = 8; ctx.strokeStyle = '#fff'; ctx.stroke()
      ctx.fillStyle = '#fff'; ctx.font = "700 40px 'DM Sans', sans-serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(String(i + 1), 0, 2)
      ctx.restore()
    })
  }
  ctx.restore()
}

function wrapText(ctx, text, x, y, width, lineHeight) {
  let line = ''
  for (const word of text.split(' ')) {
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width > width && line) { ctx.fillText(line, x, y); y += lineHeight; line = word } else line = test
  }
  if (line) ctx.fillText(line, x, y)
  return y + lineHeight
}

function page(width = 1275, height = 1650) {
  const c = document.createElement('canvas')
  c.width = width; c.height = height
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#fbfaf7'; ctx.fillRect(0, 0, width, height)
  return [c, ctx]
}

function scoreLine(a) { return `${a.acc}% accuracy · order ${a.order}/${a.total} · direction ${a.dir}/${a.total}` }

// PNG: one attempt with its scores and notes
async function attemptSheet(char, attempt) {
  const data = await charData(char)
  const [c, ctx] = page(1200, 1560)
  ctx.fillStyle = '#b15342'; ctx.font = "700 22px 'DM Sans', sans-serif"; ctx.fillText('LEARNER AS A TEACHER · WRITING PRACTICE', 80, 90)
  ctx.fillStyle = '#242321'; ctx.font = `600 64px ${CJK_FONT}`; ctx.fillText(char, 80, 170)
  ctx.font = "400 26px 'DM Sans', sans-serif"; ctx.fillStyle = '#5f5d58'; ctx.fillText(longDate(attempt.t), 180, 160)
  drawAttempt(ctx, 200, 220, 800, attempt, data)
  ctx.fillStyle = '#242321'; ctx.font = "600 34px 'DM Sans', sans-serif"; ctx.fillText(scoreLine(attempt), 80, 1090)
  ctx.font = "400 22px 'DM Sans', sans-serif"; ctx.fillStyle = '#77746e'
  ctx.fillText('Green close · amber a bit off · red needs work · grey = the model character', 80, 1130)
  let y = 1190
  ctx.font = "400 24px 'DM Sans', sans-serif"
  for (const [tone, text] of attempt.notes || []) {
    if (y > 1510) break
    ctx.fillStyle = TONE_COLOR[tone] || '#242321'; ctx.beginPath(); ctx.arc(90, y - 8, 8, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#343331'; y = wrapText(ctx, text, 110, y, 1010, 32) + 8
  }
  return c
}

// PDF pages for one character: summary + progress bars, then every attempt in a 3-column grid
async function characterPages(char, list) {
  const data = await charData(char)
  const pages = []
  const cell = 330, gapX = (1275 - 180 - 3 * cell) / 2, rowH = cell + 90
  let [c, ctx] = page()
  const best = Math.max(...list.map((a) => a.acc))
  ctx.fillStyle = '#b15342'; ctx.font = "700 20px 'DM Sans', sans-serif"; ctx.fillText('LEARNER AS A TEACHER · WRITING RECORD', 90, 100)
  ctx.fillStyle = '#242321'; ctx.font = `600 72px ${CJK_FONT}`; ctx.fillText(char, 90, 190)
  ctx.font = "400 26px 'DM Sans', sans-serif"; ctx.fillStyle = '#4f4d49'
  ctx.fillText(`${list.length} ${list.length === 1 ? 'try' : 'tries'} · best ${best}% · first ${list[0].acc}% · last ${list[list.length - 1].acc}%`, 200, 150)
  ctx.fillText(`${shortDate(list[0].t)} to ${shortDate(list[list.length - 1].t)}`, 200, 188)
  // accuracy of each try, oldest to newest; dashed line = 70%, the mark for "done"
  const chartX = 90, chartY = 240, chartW = 1095, chartH = 160
  ctx.strokeStyle = '#c6c4bf'; ctx.lineWidth = 2; ctx.setLineDash([8, 8])
  ctx.beginPath(); ctx.moveTo(chartX, chartY + chartH * 0.3); ctx.lineTo(chartX + chartW, chartY + chartH * 0.3); ctx.stroke(); ctx.setLineDash([])
  ctx.fillStyle = '#8a8781'; ctx.font = "400 18px 'DM Sans', sans-serif"; ctx.textAlign = 'right'
  ctx.fillText('70% done', chartX + chartW, chartY + chartH * 0.3 - 8); ctx.textAlign = 'left'
  ctx.strokeStyle = '#b7b4ae'; ctx.beginPath(); ctx.moveTo(chartX, chartY + chartH); ctx.lineTo(chartX + chartW, chartY + chartH); ctx.stroke()
  const barW = Math.min(48, chartW / list.length - 6)
  list.forEach((a, i) => {
    const h = Math.max(3, chartH * a.acc / 100)
    const bx = chartX + i * (barW + 6)
    ctx.fillStyle = i === list.length - 1 ? '#282725' : '#8f8b84'
    ctx.beginPath(); ctx.roundRect(bx, chartY + chartH - h, barW, h, [4, 4, 0, 0]); ctx.fill()
    if (barW >= 30) { ctx.fillStyle = '#343331'; ctx.font = "600 16px 'DM Sans', sans-serif"; ctx.textAlign = 'center'; ctx.fillText(`${a.acc}`, bx + barW / 2, chartY + chartH - h - 6); ctx.textAlign = 'left' }
  })
  let y = 460
  let col = 0
  for (const [i, a] of list.entries()) {
    if (y + rowH > 1580) { pages.push(c); [c, ctx] = page(); y = 100; col = 0 }
    const x = 90 + col * (cell + gapX)
    drawAttempt(ctx, x, y, cell, a, data)
    ctx.fillStyle = '#242321'; ctx.font = "600 20px 'DM Sans', sans-serif"; ctx.fillText(`Try ${i + 1} · ${a.acc}%`, x, y + cell + 30)
    ctx.fillStyle = '#5f5d58'; ctx.font = "400 17px 'DM Sans', sans-serif"
    ctx.fillText(`${shortDate(a.t)} · order ${a.order}/${a.total} · direction ${a.dir}/${a.total}`, x, y + cell + 56)
    col = (col + 1) % 3
    if (col === 0) y += rowH
  }
  pages.push(c)
  return pages
}

function summaryPage(all) {
  const [c, ctx] = page()
  const chars = Object.keys(all).filter((k) => all[k].length)
  ctx.fillStyle = '#b15342'; ctx.font = "700 20px 'DM Sans', sans-serif"; ctx.fillText('LEARNER AS A TEACHER · WRITING RECORD', 90, 100)
  ctx.fillStyle = '#242321'; ctx.font = "600 52px 'Newsreader', serif"; ctx.fillText('All my writing', 90, 175)
  const total = chars.reduce((n, k) => n + all[k].length, 0)
  ctx.font = "400 24px 'DM Sans', sans-serif"; ctx.fillStyle = '#4f4d49'
  ctx.fillText(`${chars.length} character${chars.length === 1 ? '' : 's'} · ${total} ${total === 1 ? 'try' : 'tries'} · saved ${longDate(Date.now())}`, 90, 220)
  const cols = [90, 230, 400, 560, 720, 900]
  ctx.font = "700 17px 'DM Sans', sans-serif"; ctx.fillStyle = '#77746e'
  ;['CHARACTER', 'TRIES', 'FIRST', 'BEST', 'LAST', 'LAST PRACTISED'].forEach((h, i) => ctx.fillText(h, cols[i], 290))
  let y = 340
  for (const k of chars) {
    if (y > 1580) break
    const l = all[k]
    ctx.strokeStyle = '#e2dfd9'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(90, y - 36); ctx.lineTo(1185, y - 36); ctx.stroke()
    ctx.fillStyle = '#242321'; ctx.font = `500 32px ${CJK_FONT}`; ctx.fillText(k, cols[0], y)
    ctx.font = "400 22px 'DM Sans', sans-serif"
    ;[l.length, `${l[0].acc}%`, `${Math.max(...l.map((a) => a.acc))}%`, `${l[l.length - 1].acc}%`, shortDate(l[l.length - 1].t)].forEach((v, i) => ctx.fillText(String(v), cols[i + 1], y))
    y += 52
  }
  return c
}

// a small PDF writer: each page is a JPEG of a canvas, US Letter size
function makePdf(canvases) {
  const enc = new TextEncoder()
  const parts = []
  const offsets = []
  let length = 0
  const push = (d) => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); length += b.length }
  const obj = (n, ...body) => { offsets[n] = length; push(`${n} 0 obj\n`); body.forEach(push); push('\nendobj\n') }
  push('%PDF-1.4\n')
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, `<< /Type /Pages /Kids [${canvases.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')}] /Count ${canvases.length} >>`)
  canvases.forEach((c, i) => {
    const jpeg = Uint8Array.from(atob(c.toDataURL('image/jpeg', 0.9).split(',')[1]), (ch) => ch.charCodeAt(0))
    const n = 3 + 3 * i
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im${i} ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`)
    const draw = `q 612 0 0 792 0 0 cm /Im${i} Do Q`
    obj(n + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`)
    obj(n + 2, `<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream')
  })
  const size = 3 + 3 * canvases.length
  const xref = length
  push(`xref\n0 ${size}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`)
  push(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}

function download(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

const fileDate = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

async function busy(button, work) {
  const label = button.textContent
  button.disabled = true
  button.textContent = 'Preparing…'
  try { await document.fonts.ready; await work() } catch (err) {
    writeDirection.className = 'write-direction miss'
    writeDirection.textContent = 'Could not make the file. Writing data needs an internet connection the first time each character is loaded.'
    console.error(err)
  } finally { button.disabled = false; button.textContent = label }
}

document.querySelector('#save-png').addEventListener('click', (e) => busy(e.currentTarget, async () => {
  const char = writing.chars[writing.index]
  const list = loadHistory()[char] || []
  const c = await attemptSheet(char, list[list.length - 1])
  download(await new Promise((r) => c.toBlob(r, 'image/png')), `writing-${char}-${fileDate()}.png`)
}))
document.querySelector('#save-char-pdf').addEventListener('click', (e) => busy(e.currentTarget, async () => {
  const char = writing.chars[writing.index]
  download(makePdf(await characterPages(char, loadHistory()[char] || [])), `writing-${char}-${fileDate()}.pdf`)
}))
async function exportAllWriting() {
  const all = loadHistory()
  const pages = [summaryPage(all)]
  for (const k of Object.keys(all)) if (all[k].length) pages.push(...await characterPages(k, all[k]))
  download(makePdf(pages), `writing-practice-${fileDate()}.pdf`)
}
document.querySelector('#save-all-pdf').addEventListener('click', (e) => busy(e.currentTarget, exportAllWriting))
document.querySelector('#progress-writing-pdf').addEventListener('click', (e) => busy(e.currentTarget, exportAllWriting))
document.querySelector('#clear-history').addEventListener('click', () => {
  const char = writing.chars[writing.index]
  if (!confirm(`Delete your saved tries for ${char}? This cannot be undone.`)) return
  const all = loadHistory()
  delete all[char]
  localStorage.setItem(HISTORY_KEY, JSON.stringify(all))
  renderHistory(false)
})

// ---------------------------------------------------------------- events

languageOptions.addEventListener('click', (event) => {
  const button = event.target.closest('[data-language]')
  if (button) updateLanguage(button.dataset.language)
})

lessonList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-lesson]')
  if (!button || button.disabled) return
  location.hash = `#/lesson/${Number(button.dataset.lesson) + 1}`
})

phraseList.addEventListener('click', (event) => {
  const write = event.target.closest('.write-button')
  if (write) return write.dataset.script === 'deva' ? openTracer(write.dataset.write, write.dataset.pinyin) : openWriter(write.dataset.write, write.dataset.pinyin)
  const button = event.target.closest('.audio-button')
  if (!button) return
  playPhrase(button.dataset.text, button, button.dataset.speed || 'normal')
})


document.querySelectorAll('[data-voice]').forEach((b) => b.addEventListener('click', () => { stopAudio(); setVoice(b.dataset.voice) }))
setVoice(voiceGender)

menuButton.addEventListener('click', () => {
  const isOpen = menuButton.getAttribute('aria-expanded') === 'true'
  menuButton.setAttribute('aria-expanded', String(!isOpen))
  mobileMenu.hidden = isOpen
})

mobileMenu.addEventListener('click', (event) => {
  if (event.target.closest('a')) {
    menuButton.setAttribute('aria-expanded', 'false')
    mobileMenu.hidden = true
  }
})

// ---------------------------------------------------------------- lesson quizzes
// Built from the lesson's own phrases (no AI involved, so the answers are always right). Question types:
// meaning (phrase -> what it means), phrase (meaning -> which phrase), listen (audio only -> which phrase),
// tones (Mandarin: which pinyin has the right tones). No hints or feedback until the end. 80% passes the lesson,
// unlocks the next one, and the learner chooses whether to go on. Every attempt is kept.
const QUIZ_KEY = 'tandem-quiz-scores'
const PASS = 80
const quizScores = () => { try { return JSON.parse(localStorage.getItem(QUIZ_KEY) || '{}') } catch { return {} } }
const pct = (a) => Math.round((100 * a.right) / a.total)
function bestScore(unitId) {
  const tries = quizScores()[unitId] || []
  return tries.length ? Math.max(...tries.map(pct)) : null
}
const openTracks = (() => { try { return JSON.parse(localStorage.getItem('tandem-open-tracks')) || {} } catch { return {} } })() // level -> true

function isUnlocked(index) {
  const list = units()
  if (!list || index === 0) return true
  if (isSide(list[index]) && openTracks[list[index].level]) return true // a side track opened early on this device
  if (sideStart(list, index)) return Boolean(completed[levelInfo(list[index].level).after])
  const before = isSide(list[index]) ? list[index - 1] : prevMain(list, index)
  return !before || Boolean(completed[before.id])
}

const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }
const TONE_MARKS = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', ü: 'ǖǘǚǜ' }
const MARKED = Object.fromEntries(Object.entries(TONE_MARKS).flatMap(([base, marks]) => [...marks].map((m) => [m, base])))

// the same pinyin with one syllable said in each of the four tones (one of them is the right answer)
function toneVariants(pinyin) {
  const chars = [...pinyin]
  const marked = chars.map((c, i) => (MARKED[c] && !(MARKED[c] === 'i' && chars[i - 1] === 'y') && !(MARKED[c] === 'u' && chars[i - 1] === 'b') ? i : -1)).filter((i) => i >= 0)
  if (!marked.length) return []
  const at = marked[Math.floor(Math.random() * marked.length)]
  return [...TONE_MARKS[MARKED[chars[at]]]].map((m) => { const c = [...chars]; c[at] = m; return c.join('') })
}

// three wrong answers: from the same lesson first, then the rest of the course
// (never another phrase that also fits: same text, or the same meaning in other words' case)
function distractors(item, field, unit, list) {
  const norm = (v) => String(v || '').toLowerCase().replace(/[.!?。！？\s]/g, '')
  const fits = (x) => norm(x.text) === norm(item.text) || norm(x.meaning) === norm(item.meaning)
  const pool = (items) => shuffle(items.filter((x) => x[field] && !fits(x)).map((x) => x[field]))
  const out = []
  for (const v of [...pool(unit.items), ...pool(list.flatMap((u) => (u === unit ? [] : u.items)))]) {
    if (!out.some((o) => norm(o) === norm(v))) out.push(v)
    if (out.length === 3) break
  }
  return out
}

// the sentence builder: tiles in order; `also` lists other orders that are just as right
const tileText = (tiles, zh) => tiles.join(zh ? '' : ' ')
const accepted = (item) => [item.build, ...(item.also || [])].map((v) => v.trim().split(/\s+/).join(' '))
const isRight = (q, pick) => (q.accept ? q.accept.includes(pick) : pick === q.answer)

function makeQuestion(type, item, unit, list, zh) {
  if (type === 'build') {
    return { type, item, answer: item.build, accept: accepted(item), ask: 'Build the sentence.', options: [],
      show: `<span class="quiz-meaning">${esc(item.meaning)}</span>` }
  }
  const options = (answer, field) => shuffle([answer, ...distractors(item, field, unit, list)])
  const code = languages[currentLanguage].code
  const phrase = (x) => (x.pinyin ? `<span lang="${zh ? 'zh-CN' : code}">${esc(x.text)}</span><small>${esc(x.pinyin)}</small>` : esc(x.text))
  const byText = (t) => unit.items.find((x) => x.text === t) || list.flatMap((u) => u.items).find((x) => x.text === t)
  if (type === 'meaning') {
    return { type, item, answer: item.meaning, ask: code !== 'en' ? 'What does this mean?' : 'What is this phrase for?',
      show: phrase(item), options: options(item.meaning, 'meaning').map((v) => [v, esc(v)]) }
  }
  if (type === 'phrase') {
    return { type, item, answer: item.text, ask: 'Which phrase matches?', show: `<span class="quiz-meaning">${esc(item.meaning)}</span>`,
      options: options(item.text, 'text').map((v) => [v, phrase(byText(v) || { text: v })]) }
  }
  if (type === 'listen') {
    return { type, item, answer: item.text, ask: 'Listen. Which one did you hear?', listen: item.text,
      options: options(item.text, 'text').map((v) => [v, phrase(byText(v) || { text: v })]) }
  }
  // tones: hear it and see the characters, pick the pinyin with the right tones
  const variants = [...new Set(toneVariants(item.pinyin))]
  return { type, item, answer: item.pinyin, ask: 'Which pinyin has the right tones?', listen: item.text,
    show: `<span lang="zh-CN">${esc(item.text)}</span>`, options: shuffle(variants).map((v) => [v, esc(v)]) }
}

function storyQuestion(s) {
  return { type: 'story', story: s.story, answer: s.answer, ask: s.q, options: shuffle([s.answer, ...s.wrong]).map((v) => [v, esc(v)]) }
}

function buildQuiz(unit, list) {
  const zh = languages[currentLanguage].code === 'zh'
  const toneable = (x) => zh && toneVariants(x.pinyin || '').length >= 4
  const types = (x) => {
    if ((x.src || unit).drill) return toneable(x) ? ['tones', 'listen'] : ['listen'] // tone and sound drills are tests of the ear
    return ['meaning', 'phrase', 'listen', ...(toneable(x) ? ['tones'] : []), ...(x.tiles?.length > 1 ? ['build', 'build'] : [])]
  }
  // questions about the conversation: all of a conversation lesson's, three from across the level in a level test
  const questions = unit.dialogue ? unit.dialogue.questions.map((q) => storyQuestion({ ...q, story: unit }))
    : unit.test ? shuffle(unit.stories).slice(0, 3).map(storyQuestion) : []
  const used = new Set()
  const target = unit.test ? 15 : Math.min(10, Math.max(8, unit.items.length + questions.length))
  for (let round = 0; questions.length < target && round < 4; round++) {
    for (const item of shuffle(unit.items)) {
      if (questions.length >= target) break
      const fresh = shuffle(types(item)).find((t) => !used.has(`${item.text}|${t}`))
      if (!fresh) continue
      const q = makeQuestion(fresh, item, unit, list, zh)
      if (q.type !== 'build' && q.options.length < 2) continue
      used.add(`${item.text}|${fresh}`)
      questions.push(q)
    }
  }
  return shuffle(questions)
}

let lessonQuiz = null
const quizBody = document.querySelector('#quiz-body')

function startLessonQuiz(index) {
  const list = units()
  const unit = list[index]
  stopAudio()
  lessonQuiz = { index, unit, questions: buildQuiz(unit, list), at: 0, picks: [] }
  document.title = `Quiz: ${unit.title} · Learner as a Teacher`
  document.querySelector('#quiz-kicker').textContent = unit.test ? `${lvName(unit.level).toUpperCase()} TEST` : `${lvName(unit.level).toUpperCase()} · LESSON ${String(index + 1).padStart(2, '0')} QUIZ`
  document.querySelector('#quiz-title').textContent = unit.title
  const next = nextUnit(list, index)
  const side = opensSide(list, unit).map((u) => lvName(u.level))
  document.querySelector('#quiz .lesson-goal').textContent = `Pass with 80% or more to ${!next ? `finish ${lvName(unit.level)}` : next.level !== unit.level ? `open ${lvName(next.level)}` : next.test ? 'unlock the level test' : 'unlock the next lesson'}${side.length ? ` and the ${side.join(' and the ')}` : ''}. No hints: you see the answers at the end.`
  document.querySelector('#quiz-back').href = `#/lesson/${index + 1}`
  const tries = quizScores()[unit.id] || []
  document.querySelector('#quiz-record').textContent = tries.length
    ? `Your record: ${tries.length} ${tries.length === 1 ? 'try' : 'tries'}, best ${bestScore(unit.id)}%, last ${pct(tries[tries.length - 1])}%.` : ''
  showQuestion()
}

function listenButtons(text) {
  return `<span class="phrase-audio quiz-listen">
    <button type="button" class="audio-button" data-quiz-play="${esc(text)}" data-speed="normal">${icon('sound')} Play</button>
    <button type="button" class="audio-button speed-button" data-quiz-play="${esc(text)}" data-speed="0.75">0.75×</button>
    <button type="button" class="audio-button speed-button" data-quiz-play="${esc(text)}" data-speed="0.5">0.5×</button></span>`
}

function showQuestion() {
  const q = lessonQuiz.questions[lessonQuiz.at]
  const n = lessonQuiz.questions.length
  quizBody.innerHTML = `
    <div class="quiz-progress"><span>Question ${lessonQuiz.at + 1} of ${n}</span><div class="progress-bar"><span style="width:${(100 * lessonQuiz.at) / n}%"></span></div></div>
    <div class="quiz-card">
      <p class="quiz-ask">${q.ask}</p>
      ${q.show ? `<p class="quiz-show">${q.show}</p>` : ''}
      ${q.listen ? listenButtons(q.listen) : ''}
      ${q.story ? storyButtons(q.story) : ''}
      ${q.type === 'build' ? builderHTML(q.item, 'quiz', true) : `
      <div class="quiz-options" role="radiogroup" aria-label="Answers">
        ${q.options.map(([value, label], i) => `<button type="button" role="radio" aria-checked="false" data-option="${i}"><b>${'ABCD'[i]}</b><span>${label}</span></button>`).join('')}
      </div>`}
      <div class="quiz-actions"><button type="button" class="primary-button" id="quiz-next" disabled>${lessonQuiz.at === n - 1 ? 'See my score' : 'Next question'} ${icon('arrow')}</button></div>
    </div>`
  if (q.listen && lessonQuiz.at > 0) setTimeout(() => quizBody.querySelector('[data-quiz-play][data-speed="normal"]')?.click(), 250)
}

function finishQuiz() {
  const right = lessonQuiz.questions.filter((q, i) => isRight(q, lessonQuiz.picks[i])).length
  const total = lessonQuiz.questions.length
  const score = Math.round((100 * right) / total)
  const passed = score >= PASS
  const all = quizScores()
  all[lessonQuiz.unit.id] = [...(all[lessonQuiz.unit.id] || []), { t: Date.now(), right, total }].slice(-30)
  localStorage.setItem(QUIZ_KEY, JSON.stringify(all))
  logActivity('quizzes')
  reviewMissed(lessonQuiz.questions.filter((q, i) => q.item && !isRight(q, lessonQuiz.picks[i])).map((q) => q.item))
  if (passed && !completed[lessonQuiz.unit.id]) logActivity('lessons')
  if (passed) { completed[lessonQuiz.unit.id] = true; localStorage.setItem('tandem-completed', JSON.stringify(completed)) }
  renderLessons()
  const list = units()
  const nextU = nextUnit(list, lessonQuiz.index)
  const hasNext = Boolean(nextU)
  const sideOpen = opensSide(list, lessonQuiz.unit).map((u) => `The ${lvName(u.level)} is open too.`).join(' ')
  const tries = all[lessonQuiz.unit.id]
  const prev = tries.length > 1 ? pct(tries[tries.length - 2]) : null
  const zhCode = languages[currentLanguage].code === 'zh'
  const label = (q, v) => (q.type === 'build'
    ? (v ? `<span lang="${zhCode ? 'zh-CN' : 'en'}">${esc(tileText(v.split(' '), zhCode))}</span>` : '<i>no answer</i>')
    : q.options.find(([value]) => value === v)?.[1] ?? '<i>no answer</i>')
  quizBody.innerHTML = `
    <div class="quiz-result ${passed ? 'pass' : 'fail'}">
      <p class="quiz-score"><strong>${score}%</strong><span>${right} of ${total} right</span></p>
      <h3>${passed ? 'Passed.' : `Not yet. You need ${PASS}% to pass.`}</h3>
      <p>${passed
        ? (hasNext ? `${nextU.level !== lessonQuiz.unit.level ? `${lvName(nextU.level)} is open` : nextU.test ? `The ${lvName(lessonQuiz.unit.level)} test is unlocked` : `Lesson ${list.indexOf(nextU) + 1} is unlocked`}. ${sideOpen ? sideOpen + ' ' : ''}Go on now, or stay and practise this ${lessonQuiz.unit.test ? 'level' : 'lesson'} more.` : `You've finished ${lvName(lessonQuiz.unit.level)}.`)
        : `Go over the phrases you missed below, then try again.`}
        ${prev !== null ? ` Last time you scored ${prev}%.` : ''}</p>
      <div class="quiz-result-actions">
        ${passed && hasNext ? `<a class="primary-button" href="#/lesson/${list.indexOf(nextU) + 1}">${nextU.level !== lessonQuiz.unit.level ? `Start ${lvName(nextU.level)}` : nextU.test ? `Go to the ${lvName(lessonQuiz.unit.level)} test` : `Continue to lesson ${list.indexOf(nextU) + 1}`} ${icon('arrow')}</a>` : ''}
        ${passed ? opensSide(list, lessonQuiz.unit).map((u) => `<a class="lesson-step" href="#/lesson/${list.indexOf(u) + 1}">Start the ${esc(lvName(u.level))} ${icon('arrow')}</a>`).join('') : ''}
        <a class="${passed ? 'lesson-step' : 'primary-button'}" href="#/lesson/${lessonQuiz.index + 1}">${passed ? 'Stay on this lesson' : `Review the lesson ${icon('arrow')}`}</a>
        <button type="button" class="lesson-step" id="quiz-retake">Retake the quiz</button>
      </div>
    </div>
    <ol class="quiz-review">
      ${lessonQuiz.questions.map((q, i) => {
        const ok = isRight(q, lessonQuiz.picks[i])
        return `<li class="${ok ? 'right' : 'wrong'}" data-review="${i}">
          <p class="quiz-review-q"><b>${ok ? 'Right' : 'Wrong'}</b> ${q.ask} ${q.show ? `<span class="quiz-review-show">${q.show}</span>` : ''}</p>
          ${ok ? `<p>${label(q, q.answer)}</p>` : `<p class="yours">Your answer: ${label(q, lessonQuiz.picks[i])}</p><p class="correct">Correct: ${label(q, q.answer)}</p>`}
          ${q.story ? storyButtons(q.story) : listenButtons(q.item.text)}
        </li>`
      }).join('')}
    </ol>`
  window.scrollTo({ top: 0, behavior: 'instant' })
}

quizBody.addEventListener('click', (event) => {
  const play = event.target.closest('[data-quiz-play]')
  if (play) return playPhrase(play.dataset.quizPlay, play, play.dataset.speed)
  const story = event.target.closest('[data-story-play]')
  if (story) { // during the quiz: this question's conversation; on the results page: that answer's
    const review = story.closest('[data-review]')
    const q = lessonQuiz.questions[review ? Number(review.dataset.review) : lessonQuiz.at]
    return playDialogue(q?.story, story.dataset.speed, story)
  }
  const tile = event.target.closest('[data-tile]')
  if (tile) {
    const box = moveTile(tile)
    const done = !box.querySelector('.builder-bank [data-tile]')
    lessonQuiz.picks[lessonQuiz.at] = done ? builtAnswer(box) : undefined
    quizBody.querySelector('#quiz-next').disabled = !done
    return
  }
  const option = event.target.closest('[data-option]')
  if (option) {
    quizBody.querySelectorAll('[data-option]').forEach((b) => b.setAttribute('aria-checked', String(b === option)))
    lessonQuiz.picks[lessonQuiz.at] = lessonQuiz.questions[lessonQuiz.at].options[Number(option.dataset.option)][0]
    quizBody.querySelector('#quiz-next').disabled = false
    return
  }
  if (event.target.closest('#quiz-next')) {
    stopAudio()
    lessonQuiz.at += 1
    if (lessonQuiz.at < lessonQuiz.questions.length) showQuestion()
    else finishQuiz()
    return
  }
  if (event.target.closest('#quiz-retake')) startLessonQuiz(lessonQuiz.index)
})

// ---------------------------------------------------------------- goals, practice time and streak
// Practice time counts while the app is open and in use: every 15 seconds, if the page is visible and the learner did
// something (click, key, scroll, audio) in the last minute. A day "counts" once it reaches the daily minutes goal.
// The streak is the run of such days up to today (today only adds once it's reached). All saved on this device.

const GOALS_KEY = 'tandem-goals'
const ACTIVITY_KEY = 'tandem-activity'
const WHY = [['work', 'Work'], ['travel', 'Travel'], ['family', 'Family & friends'], ['move', 'Moving there'], ['study', 'Study or an exam'], ['fun', 'Just for fun']]
const DAY_CHOICES = [3, 4, 5, 6, 7]
const MINUTE_CHOICES = [5, 10, 15, 20, 30]
// lessons that suit each reason, matched on the lesson id
const WHY_LESSONS = {
  work: ['work', 'interview', 'meeting', 'formal', 'polite', 'opinion', 'agree', 'message', 'email'],
  travel: ['sh-', 'travel', 'hotel', 'train', 'tickets', 'directions', 'taxi', 'restaurant', 'cafe', 'numbers'],
  family: ['family', 'people', 'invite', 'story', 'phone', 'smalltalk', 'day', 'routine'],
  move: ['rent', 'bank', 'doctor', 'pharmacy', 'delivery', 'return', 'shopping', 'notice', 'appointment'],
  study: ['test', 'questions', 'compare', 'because', 'linkers', 'perfect', 'le', 'past', 'describe'],
  fun: ['idioms', 'story', 'discuss', 'opinion', 'smalltalk', 'invite'],
}

const loadJSON = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) || fallback } catch { return fallback } }
const goals = () => loadJSON(GOALS_KEY, null)
const activity = () => loadJSON(ACTIVITY_KEY, {})
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const mondayOf = (d = new Date()) => addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -((d.getDay() + 6) % 7))
const minutesOn = (key, all = activity()) => Math.floor((all[key]?.sec || 0) / 60)

function logActivity(field, amount = 1) {
  const all = activity()
  const key = dayKey()
  all[key] = { sec: 0, ...(all[key] || {}) }
  all[key][field] = (all[key][field] || 0) + amount
  // keep about a year
  const keys = Object.keys(all).sort()
  for (const old of keys.slice(0, Math.max(0, keys.length - 400))) delete all[old]
  localStorage.setItem(ACTIVITY_KEY, JSON.stringify(all))
}

let lastUse = Date.now()
;['click', 'keydown', 'scroll', 'pointerdown', 'touchstart'].forEach((e) => window.addEventListener(e, () => { lastUse = Date.now() }, { passive: true }))
player.addEventListener('playing', () => { lastUse = Date.now() })
setInterval(() => {
  if (document.visibilityState !== 'visible' || Date.now() - lastUse > 60000) return
  const before = goalDayMet(dayKey())
  logActivity('sec', 15)
  if (goalDayMet(dayKey()) !== before || Math.random() < 0.25) renderGoalBits() // redraw now and then, and when the day is met
}, 15000)

function goalDayMet(key, all = activity(), g = goals()) {
  return Boolean(g) && minutesOn(key, all) >= g.minutes
}

function streak(all = activity(), g = goals()) {
  if (!g) return 0
  let n = 0
  let d = new Date()
  if (!goalDayMet(dayKey(d), all, g)) d = addDays(d, -1) // today still has time
  while (goalDayMet(dayKey(d), all, g)) { n += 1; d = addDays(d, -1) }
  return n
}

function weekSummary(start = mondayOf(), all = activity(), g = goals()) {
  const days = [...Array(7)].map((_, i) => addDays(start, i))
  const met = days.filter((d) => goalDayMet(dayKey(d), all, g)).length
  const minutes = days.reduce((s, d) => s + minutesOn(dayKey(d), all), 0)
  const lessons = days.reduce((s, d) => s + (all[dayKey(d)]?.lessons || 0), 0)
  return { days, met, minutes, lessons, target: g ? g.days : 0 }
}

// the plan for a target level: lessons (and their minutes) still to pass, and the pace that needs
const lessonMinutes = (u) => Number((u.detail.match(/(\d+)\s*min/) || [])[1] || 10)
function targetPlan(g, list = units()) {
  const code = languages[currentLanguage].code
  const t = g?.targets?.[code]
  if (!t || !list) return null
  const opener = list.find((u) => u.id === levelInfo(t.level).after)
  const inPath = (u) => (opener ? u.level === t.level || (u.level <= opener.level && !levelInfo(u.level).after)
    : u.level <= t.level && !levelInfo(u.level).after)
  const left = list.filter((u) => inPath(u) && !completed[u.id])
  const minutesLeft = left.reduce((s, u) => s + lessonMinutes(u), 0)
  const daysLeft = Math.ceil((new Date(`${t.by}T23:59:59`) - new Date()) / 86400000)
  const weeks = Math.max(daysLeft / 7, 1 / 7)
  const perWeek = left.length / weeks
  const needDaily = minutesLeft / Math.max(1, weeks * g.days) // minutes on each practice day
  const weeksAtPace = minutesLeft / Math.max(1, g.minutes * g.days)
  return { t, left, minutesLeft, daysLeft, perWeek, needDaily, finishBy: addDays(new Date(), Math.ceil(weeksAtPace * 7)) }
}
const longDay = (d) => d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })

function planText(g) {
  const p = targetPlan(g)
  if (!p) return ''
  if (!p.left.length) return `<b>Done.</b> You've passed everything ${levelInfo(p.t.level).after ? `for the ${lvName(p.t.level)}` : `up to Level ${p.t.level}`}. Pick the next level.`
  if (p.daysLeft < 1) return `<b>That date has passed.</b> Pick a new date.`
  const lessons = `${p.left.length} lesson${p.left.length === 1 ? '' : 's'} and tests to go (about ${Math.round(p.minutesLeft / 6) / 10} hours)`
  const pace = `That's about ${p.perWeek < 1 ? 'one every ' + Math.round(7 / p.perWeek) + ' days' : Math.ceil(p.perWeek) + ' a week'}.`
  if (p.needDaily <= g.minutes) {
    return `<b>On track.</b> ${lessons}. ${pace} Your ${g.minutes} minutes on ${g.days} days a week covers it; at that pace you'd finish around ${longDay(p.finishBy)}.`
  }
  return `<b>Ambitious.</b> ${lessons}. ${pace} You'd need about ${Math.ceil(p.needDaily / 5) * 5} minutes on each of your ${g.days} days. At ${g.minutes} minutes a day you'd finish around ${longDay(p.finishBy)}; move the date, or add days or minutes.`
}

const lessonHref = (u, list = units()) => `#/lesson/${list.indexOf(u) + 1}`
function suggestions(g) {
  const list = units()
  if (!g?.why || !list) return []
  const words = WHY_LESSONS[g.why] || []
  return list.filter((u, i) => !u.test && !completed[u.id] && isUnlocked(i) === true && words.some((w) => u.id.split('-').slice(2).join('-').includes(w)))
    .concat(list.filter((u) => !u.test && !completed[u.id] && words.some((w) => u.id.split('-').slice(2).join('-').includes(w))))
    .filter((u, i, a) => a.indexOf(u) === i).slice(0, 4)
}

// ---- the goals page form
let draft = null
function chip(group, value, label, on) {
  return `<button type="button" class="goal-chip" data-goal="${group}" data-value="${value}" aria-pressed="${on}">${esc(label)}</button>`
}
function renderGoalsPage() {
  const g = goals()
  const code = languages[currentLanguage].code
  const list = units()
  draft = draft || { why: g?.why || '', days: g?.days || 5, minutes: g?.minutes || 10, targets: { ...(g?.targets || {}) } }
  document.querySelector('#goal-why').innerHTML = WHY.map(([v, l]) => chip('why', v, l, draft.why === v)).join('')
  document.querySelector('#goal-days').innerHTML = DAY_CHOICES.map((n) => chip('days', n, `${n}`, draft.days === n)).join('')
  document.querySelector('#goal-minutes').innerHTML = MINUTE_CHOICES.map((n) => chip('minutes', n, `${n} min`, draft.minutes === n)).join('')
  document.querySelector('#goal-lang-name').textContent = `in ${languages[currentLanguage].name}`
  const levels = list ? [...new Set(list.map((u) => u.level))] : []
  const t = draft.targets[code]
  document.querySelector('#goal-level').innerHTML = `<option value="">No target</option>` + levels.map((lv) =>
    `<option value="${lv}" ${t?.level === lv ? 'selected' : ''}>${esc(lvName(lv))}${levelInfo(lv).title && !levelInfo(lv).label ? ` · ${esc(levelInfo(lv).title)}` : ''}</option>`).join('')
  const date = document.querySelector('#goal-date')
  date.min = dayKey(addDays(new Date(), 1))
  date.value = t?.by || ''
  date.disabled = !t
  document.querySelector('#goal-plan').innerHTML = t ? planText(draft) : (list ? 'Pick a level and a date to see the pace you need.' : `${esc(languages[currentLanguage].name)} lessons are on the way.`)
  const sug = suggestions(draft)
  document.querySelector('#goal-suggest').innerHTML = sug.length ? `
    <p class="goal-suggest-title">Lessons that fit your reason</p>
    <ul>${sug.map((u) => `<li><a href="${lessonHref(u, list)}">${esc(u.title)}</a><small>${esc(lvName(u.level))}${isUnlocked(list.indexOf(u)) ? '' : ' · unlocks as you go'}</small></li>`).join('')}</ul>` : ''
  document.querySelector('#goals-week').innerHTML = g ? weekSentence() : ''
  renderHistory4()
}

function weekSentence() {
  const g = goals()
  const w = weekSummary()
  const today = minutesOn(dayKey())
  const s = streak()
  return `<p><b>${w.met} of ${g.days}</b> days this week · <b>${today} of ${g.minutes}</b> minutes today · <b>${s}</b> day streak</p>`
}

function renderHistory4() {
  const g = goals()
  const all = activity()
  const rows = [0, 1, 2, 3].map((k) => {
    const start = addDays(mondayOf(), -7 * k)
    return { start, ...weekSummary(start, all, g) }
  })
  document.querySelector('#goals-history').innerHTML = `<table class="progress-table"><thead><tr><th>Week of</th><th>Days goal met</th><th>Minutes</th><th>Lessons passed</th></tr></thead><tbody>${rows.map((r, k) => `
    <tr><td>${k === 0 ? 'This week' : r.start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</td><td>${g ? `${r.met} of ${g.days}` : '–'}</td><td>${r.minutes}</td><td>${r.lessons}</td></tr>`).join('')}</tbody></table>`
}

document.querySelector('#goals-form').addEventListener('click', (event) => {
  const c = event.target.closest('[data-goal]')
  if (!c) return
  const v = c.dataset.value
  draft[c.dataset.goal] = c.dataset.goal === 'why' ? (draft.why === v ? '' : v) : Number(v)
  document.querySelector('#goal-saved').textContent = ''
  renderGoalsPage()
})
document.querySelector('#goal-level').addEventListener('change', (event) => {
  const code = languages[currentLanguage].code
  const lv = Number(event.target.value)
  if (!lv) delete draft.targets[code]
  else draft.targets[code] = { level: lv, by: draft.targets[code]?.by || dayKey(addDays(new Date(), 90)) }
  renderGoalsPage()
})
document.querySelector('#goal-date').addEventListener('change', (event) => {
  const code = languages[currentLanguage].code
  if (draft.targets[code] && event.target.value) draft.targets[code].by = event.target.value
  renderGoalsPage()
})
document.querySelector('#goals-form').addEventListener('submit', (event) => {
  event.preventDefault()
  localStorage.setItem(GOALS_KEY, JSON.stringify({ ...draft, set: Date.now() }))
  document.querySelector('#goal-saved').textContent = 'Saved. Your week and streak now track these goals.'
  renderGoalsPage()
  renderGoalBits()
})

// ---- the weekly card, the streak badge and the Progress block
function renderGoalBits() {
  const g = goals()
  const all = activity()
  const s = streak(all, g)
  document.querySelector('#streak-text').textContent = g ? `${s} day streak` : 'Set a goal'
  document.querySelector('#week-streak').textContent = s
  document.querySelector('#week-streak-label').textContent = s === 1 ? 'day streak' : 'day streak'
  const w = weekSummary(mondayOf(), all, g)
  const pctWeek = g ? Math.min(100, Math.round((100 * w.met) / g.days)) : 0
  const ring = document.querySelector('#week-ring')
  ring.style.background = `conic-gradient(var(--accent) ${pctWeek * 3.6}deg, #dcdad5 0)`
  ring.setAttribute('aria-label', g ? `${w.met} of ${g.days} practice days this week` : 'No weekly goal yet')
  document.querySelector('#week-ring-text').textContent = `${pctWeek}%`
  const todayKey = dayKey()
  document.querySelector('#week-days').innerHTML = w.days.map((d) => {
    const key = dayKey(d)
    const met = goalDayMet(key, all, g)
    const isToday = key === todayKey
    const letter = d.toLocaleDateString(undefined, { weekday: 'narrow' })
    const mins = minutesOn(key, all)
    const label = `${d.toLocaleDateString(undefined, { weekday: 'long' })}: ${mins} minutes${met ? ', goal met' : ''}`
    return `<div title="${label}" aria-label="${label}"><span class="${met ? 'done' : ''} ${isToday && !met ? 'today' : ''} ${!met && mins > 0 ? 'some' : ''}">${met ? icon('check') : letter}</span><small>${isToday ? 'Today' : ''}</small></div>`
  }).join('')
  const today = minutesOn(todayKey, all)
  document.querySelector('#week-note').innerHTML = !g
    ? 'Set a goal to track your week: how many days, and how many minutes a day.'
    : goalDayMet(todayKey, all, g)
      ? `Today's goal is done (${today} min). ${w.met >= g.days ? `That's your ${g.days} days for the week. Anything more is a bonus.` : `${g.days - w.met} more day${g.days - w.met === 1 ? '' : 's'} to reach this week's goal.`}`
      : `You're ${g.minutes - today} minute${g.minutes - today === 1 ? '' : 's'} away from today's goal. ${w.met} of ${g.days} days done this week.`
  const pg = document.querySelector('#progress-goals')
  if (pg) {
    const plan = g ? planText(g) : ''
    pg.innerHTML = g
      ? `${weekSentence()}<p class="progress-note">Goal: ${g.minutes} minutes a day, ${g.days} days a week${g.why ? ` · for ${esc(WHY.find(([v]) => v === g.why)?.[1].toLowerCase() || g.why)}` : ''}.</p>${plan ? `<p class="goal-plan">${plan}</p>` : ''}<a class="lesson-step" href="#/goals">Change my goals</a>`
      : `<p class="progress-note">No goals yet. Set how often you want to practise and a level to reach.</p><a class="primary-button" href="#/goals">Set my goals ${icon('arrow')}</a>`
  }
}

// ---------------------------------------------------------------- review (spaced repetition)
// Every phrase from a passed lesson joins the review deck; a quiz answer you missed joins it at once. Each phrase sits
// in a box: "Knew it" moves it up a box and it comes back later (1, 3, 7, 16, 35 days); "Didn't know" sends it back to
// box 0, and it comes back again at the end of today's session. From box 2 the card is sometimes turned round:
// you see the meaning and say the phrase. Up to 10 new phrases a day. Saved on this device, per language.

const REVIEW_KEY = 'tandem-review'
const INTERVALS = [0, 1, 3, 7, 16, 35]
const NEW_PER_DAY = 10
const SESSION_MAX = 20
const reviewAll = () => loadJSON(REVIEW_KEY, {})
function saveReview(code, deck) {
  const all = reviewAll()
  all[code] = deck
  localStorage.setItem(REVIEW_KEY, JSON.stringify(all))
}
const reviewDeck = (code = languages[currentLanguage].code) => reviewAll()[code] || {}

// the phrases a learner can review: items of lessons they've passed (not level tests)
function reviewable(list = units()) {
  if (!list) return []
  const seen = new Set()
  return list.filter((u) => !u.test && completed[u.id]).flatMap((u) => u.items).filter((x) => !seen.has(x.text) && seen.add(x.text))
}
const itemByText = (text, list = units()) => (list || []).flatMap((u) => (u.test ? [] : u.items)).find((x) => x.text === text)

// a phrase missed in a quiz: due now, box 0
function reviewMissed(items) {
  const code = languages[currentLanguage].code
  const deck = reviewDeck(code)
  const today = dayKey()
  for (const x of items) deck[x.text] = { box: 0, due: today, right: deck[x.text]?.right || 0, wrong: (deck[x.text]?.wrong || 0) + 1, added: deck[x.text]?.added || today }
  saveReview(code, deck)
}

function reviewCounts(list = units()) {
  const deck = reviewDeck()
  const today = dayKey()
  const due = Object.entries(deck).filter(([t, c]) => c.due <= today && itemByText(t, list)).length
  const newToday = Object.values(deck).filter((c) => c.intro === today).length // brand-new phrases started today
  const fresh = Math.min(Math.max(0, NEW_PER_DAY - newToday), reviewable(list).filter((x) => !deck[x.text]).length)
  const learned = Object.values(deck).filter((c) => c.box >= 3).length
  const tomorrow = Object.values(deck).filter((c) => c.due === dayKey(addDays(new Date(), 1))).length
  return { due, fresh, learned, total: Object.keys(deck).length, tomorrow }
}

let session = null // { queue: [{item, reverse}], at, revealed, done, again: Set }

function startReview() {
  const list = units()
  const deck = reviewDeck()
  const today = dayKey()
  const due = Object.entries(deck).filter(([t, c]) => c.due <= today).sort((a, b) => a[1].box - b[1].box || a[1].due.localeCompare(b[1].due))
    .map(([t, c]) => ({ item: itemByText(t, list), card: c })).filter((x) => x.item)
  const { fresh } = reviewCounts(list)
  const newOnes = reviewable(list).filter((x) => !deck[x.text]).slice(0, fresh).map((item) => ({ item, card: { box: 0, fresh: true } }))
  const queue = [...due, ...newOnes].slice(0, SESSION_MAX).map(({ item, card }) => ({
    item, fresh: Boolean(card.fresh),
    // turned round (meaning -> phrase) from box 2 on, every other box, when the meaning is short enough to be a prompt
    reverse: card.box >= 2 && card.box % 2 === 0 && item.meaning.length <= 70,
  }))
  session = { queue, at: 0, revealed: false, done: 0, right: 0, again: new Set() }
  renderReview()
}

function renderReview() {
  const code = languages[currentLanguage].code
  const lang = code === 'zh' ? 'zh-CN' : code
  const list = units()
  const c = reviewCounts(list)
  document.querySelector('#review-stats').innerHTML = list
    ? `<b>${c.due}</b> due · <b>${c.fresh}</b> new today · <b>${c.learned}</b> learned well`
    : `${esc(languages[currentLanguage].name)} lessons are on the way.`
  const card = session?.queue[session.at]
  const face = { ask: document.querySelector('#review-ask'), prompt: document.querySelector('#review-prompt'), sub: document.querySelector('#review-sub'), answer: document.querySelector('#review-answer') }
  const reveal = document.querySelector('#reveal-button')
  const grade = document.querySelector('#review-grade')
  const audio = [practiceListen, ...document.querySelectorAll('[data-practice-speed]')]
  practiceCard.classList.toggle('revealed', Boolean(session?.revealed))
  if (!card) {
    const empty = !reviewable(list).length && !Object.keys(reviewDeck()).length
    face.ask.textContent = empty ? 'Nothing to review yet' : 'All done for today'
    face.prompt.textContent = empty ? '—' : '✓'
    face.prompt.removeAttribute('lang')
    face.sub.textContent = empty
      ? 'Pass a lesson’s quiz and its phrases start coming back here.'
      : session?.done ? `${session.right} of ${session.done} known this session. ${c.tomorrow ? `${c.tomorrow} phrase${c.tomorrow === 1 ? '' : 's'} come back tomorrow.` : 'Come back tomorrow.'}` : `${c.tomorrow ? `${c.tomorrow} phrase${c.tomorrow === 1 ? '' : 's'} come back tomorrow.` : 'Pass another lesson to add more phrases.'}`
    face.answer.hidden = true
    reveal.hidden = !(c.due || c.fresh)
    reveal.innerHTML = `Start reviewing ${icon('arrow')}`
    grade.hidden = true
    audio.forEach((b) => { b.hidden = true })
    document.querySelector('#review-count').textContent = ''
    return
  }
  const { item, reverse } = card
  const said = `<span lang="${lang}">${esc(item.text)}</span>${item.pinyin ? `<small>${esc(item.pinyin)}</small>` : ''}`
  face.ask.textContent = card.fresh ? 'New phrase' : reverse ? (code === 'en' ? 'What would you say?' : `How do you say this in ${code === 'zh' ? 'Chinese' : languages[currentLanguage].name}?`) : (code === 'en' ? 'When would you say this?' : 'What does it mean?')
  if (reverse) {
    face.prompt.removeAttribute('lang')
    face.prompt.textContent = item.meaning
    face.sub.textContent = 'Say it out loud, then check.'
  } else {
    face.prompt.setAttribute('lang', lang)
    face.prompt.textContent = item.text
    face.sub.textContent = item.pinyin || 'Say it out loud, then check.'
  }
  face.answer.hidden = !session.revealed
  face.answer.innerHTML = reverse ? said : `<span>${esc(item.meaning)}</span>${item.note ? `<small>${esc(item.note)}</small>` : ''}`
  // a turned-round card would give its answer away if it could be played before checking
  audio.forEach((b) => { b.hidden = reverse && !session.revealed })
  reveal.hidden = session.revealed
  reveal.innerHTML = `Show the answer ${icon('arrow')}`
  grade.hidden = !session.revealed
  document.querySelector('#review-count').textContent = `${session.at + 1} of ${session.queue.length}`
}

function gradeReview(knew) {
  const code = languages[currentLanguage].code
  const deck = reviewDeck(code)
  const { item } = session.queue[session.at]
  const today = dayKey()
  const old = deck[item.text] || { box: 0, right: 0, wrong: 0, added: today, intro: today }
  const box = knew ? Math.min(old.box + 1, INTERVALS.length - 1) : 0
  deck[item.text] = { ...old, box, due: dayKey(addDays(new Date(), knew ? INTERVALS[box] : 0)), right: old.right + (knew ? 1 : 0), wrong: old.wrong + (knew ? 0 : 1), last: today }
  saveReview(code, deck)
  logActivity('reviews')
  session.done += 1
  if (knew) session.right += 1
  else if (!session.again.has(item.text)) { // once more at the end of this session
    session.again.add(item.text)
    session.queue.push({ item, reverse: false, fresh: false })
  }
  session.at += 1
  session.revealed = false
  stopAudio()
  renderReview()
  renderHome()
}

const reviewText = () => session?.queue[session.at]?.item.text
revealButton.addEventListener('click', () => {
  if (!session?.queue[session.at]) return startReview()
  session.revealed = true
  renderReview()
  const card = session.queue[session.at]
  if (card.reverse) playPhrase(card.item.text, practiceListen)
})
document.querySelector('#review-grade').addEventListener('click', (event) => {
  const b = event.target.closest('[data-grade]')
  if (b && session?.revealed) gradeReview(b.dataset.grade === '1')
})
practiceListen.addEventListener('click', () => reviewText() && playPhrase(reviewText(), practiceListen))
document.querySelectorAll('[data-practice-speed]').forEach((b) => b.addEventListener('click', () => reviewText() && playPhrase(reviewText(), b, b.dataset.practiceSpeed)))
document.addEventListener('keydown', (event) => { // space to show, 1 / 2 to grade, on the review page
  if (!session || document.querySelector('#practice').hidden || event.target.closest('input, textarea, select')) return
  if (event.key === ' ' && !session.revealed && session.queue[session.at]) { event.preventDefault(); revealButton.click() }
  if (session.revealed && (event.key === '1' || event.key === '2')) gradeReview(event.key === '2')
})

// ---------------------------------------------------------------- home: today's phrase, progress, minutes
let todayPhrase = null
function renderHome() {
  const language = languages[currentLanguage]
  const list = units()
  const deck = reviewDeck()
  const today = dayKey()
  const dueText = Object.entries(deck).filter(([, c]) => c.due <= today).sort((a, b) => a[1].box - b[1].box).map(([t]) => t).find((t) => itemByText(t, list))
  const next = list?.[activeLesson]?.items?.[0]
  todayPhrase = (dueText && itemByText(dueText, list)) || (next && { ...next }) || { text: language.greeting, pinyin: ['zh', 'hi'].includes(language.code) ? language.pronunciation : '', meaning: language.translation }
  document.querySelector('#word-card-label').textContent = dueText ? 'Due for review' : list ? 'Next up' : 'Today’s phrase'
  document.querySelectorAll('[data-language-greeting]').forEach((el) => { el.textContent = todayPhrase.text })
  document.querySelector('[data-language-pronunciation]').textContent = todayPhrase.pinyin || ''
  document.querySelector('[data-language-translation]').textContent = todayPhrase.meaning
  document.querySelector('#word-card').setAttribute('aria-label', `${document.querySelector('#word-card-label').textContent}: ${todayPhrase.text}`)
  speakButton.setAttribute('aria-label', `Listen to ${todayPhrase.text}`)
  const done = list ? list.filter((u) => completed[u.id]).length : 0
  const pctDone = list ? Math.round((100 * done) / list.length) : 0
  document.querySelector('[data-language-progress]').style.width = `${pctDone}%`
  document.querySelector('#card-progress').setAttribute('aria-label', list ? `${done} of ${list.length} ${language.name} lessons passed` : 'No lessons yet')
  const line = document.querySelector('.roadmap-line span')
  if (line) line.style.width = `${Math.max(2, pctDone)}%`
  const g = goals()
  const mins = minutesOn(today)
  document.querySelector('#hero-minutes').textContent = g ? `${mins} of ${g.minutes} minutes today` : mins ? `${mins} minute${mins === 1 ? '' : 's'} today` : 'Start today’s practice'
}
speakButton.addEventListener('click', () => todayPhrase && playPhrase(todayPhrase.text, speakButton))
document.querySelectorAll('[data-hero-speed]').forEach((b) => b.addEventListener('click', () => todayPhrase && playPhrase(todayPhrase.text, b, b.dataset.heroSpeed)))

// ---------------------------------------------------------------- pages
// Each part of the app is its own page: #/ (home), #/learn, #/lesson/<n>, #/practice, #/progress. The address
// changes with the page, so the browser's back button and bookmarks work.
const PAGES = ['home', 'learn', 'lesson', 'quiz', 'practice', 'progress', 'goals', 'about', 'show']
const PAGE_TITLES = { home: 'Learner as a Teacher — Learn enough to start talking', learn: 'Lessons · Learner as a Teacher', practice: 'Practice · Learner as a Teacher', progress: 'Progress · Learner as a Teacher', goals: 'Goals · Learner as a Teacher', about: 'About · Learner as a Teacher', show: 'Show this · Learner as a Teacher' }

function route({ scroll = true } = {}) {
  const [, name = '', arg = ''] = location.hash.match(/^#\/?([a-z-]*)\/?(\d*)/) || []
  let page = PAGES.includes(name) ? name : { 'lesson-path': 'learn', top: 'home' }[name] || 'home'
  if (page === 'lesson' || page === 'quiz') {
    const list = units()
    const index = Number(arg) - 1
    if (list && list[index] && isUnlocked(index)) {
      activeLesson = index
      renderLessons()
      if (page === 'lesson') openLesson(index)
      else startLessonQuiz(index)
    } else page = 'learn' // unknown or locked lesson, or lessons still loading
  }
  if (page === 'progress') renderProgress()
  if (page === 'goals') { draft = null; renderGoalsPage() }
  if (page === 'show') renderShow()
  else closeShow()
  if (page === 'practice') { if (!session || session.at >= session.queue.length) startReview(); else renderReview() }
  renderGoalBits()
  renderHome()
  if (page !== 'lesson' && page !== 'quiz') document.title = PAGE_TITLES[page]
  document.querySelectorAll('[data-page]').forEach((el) => {
    el.hidden = el.dataset.page !== page || (el === roadmap && currentLanguage !== 'mandarin')
  })
  const section = page === 'lesson' || page === 'quiz' || page === 'show' ? 'learn' : page === 'goals' ? 'progress' : page
  document.querySelectorAll('[data-nav]').forEach((a) => {
    a.classList.toggle('active', a.dataset.nav === section)
    if (a.dataset.nav === section) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  })
  continueButton.href = units() ? `#/lesson/${activeLesson + 1}` : '#/learn'
  if (scroll) {
    stopAudio()
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
}

// ---- show-this cards: big Mandarin text to hold up for a driver, a waiter or a passer-by (#/show)
const SHOW_KEY = 'tandem-show-hotel'
const showHotel = () => { try { return JSON.parse(localStorage.getItem(SHOW_KEY)) || {} } catch { return {} } }
let showCards = []

function renderShow() {
  const zh = languages[currentLanguage].code === 'zh'
  const cur = curricula.zh
  document.querySelector('#show-hotel').hidden = !zh
  const grid = document.querySelector('#show-grid')
  if (!zh) {
    grid.innerHTML = `<p class="progress-note">Show-this cards are for Mandarin. Switch to 普通话 on the Home page to use them.</p>`
    return
  }
  const hotel = showHotel()
  document.querySelector('#show-hotel-name').value = hotel.name || ''
  document.querySelector('#show-hotel-address').value = hotel.address || ''
  const items = cur?.show || []
  const toHotel = items.find((x) => x.text === '请带我去这个地址。')
  showCards = [
    ...(hotel.name || hotel.address ? [{ big: [hotel.name, hotel.address].filter(Boolean).join('\n'), sub: toHotel?.text || '', pinyin: toHotel?.pinyin || '', meaning: `My hotel${toHotel ? `. ${toHotel.meaning}` : ''}`, item: toHotel, hotel: true }] : []),
    ...items.filter((x) => x !== toHotel).map((x) => ({ big: x.text, pinyin: x.pinyin, meaning: x.meaning, note: x.note, item: x })),
  ]
  const hint = hotel.name || hotel.address ? '' : `<p class="progress-note show-hint">Add your hotel’s name and address to get a taxi card for it.</p>`
  grid.innerHTML = (showCards.length ? hint : `<p class="progress-note">The cards are still loading.</p>`) + showCards.map((c, i) => `
    <article class="show-card ${c.hotel ? 'hotel' : ''}">
      <button type="button" class="show-open" data-show="${i}" aria-label="Show full screen: ${esc(c.meaning)}">
        <span class="show-han" lang="zh-CN">${esc(c.big).replace(/\n/g, '<br>')}</span>
        ${c.hotel && c.sub ? `<span class="show-han-sub" lang="zh-CN">${esc(c.sub)}</span>` : ''}
        ${c.pinyin && !c.hotel ? `<span class="phrase-pinyin">${esc(c.pinyin)}</span>` : ''}
        <span class="phrase-meaning">${esc(c.meaning)}</span>
        ${c.note ? `<span class="phrase-note">${esc(c.note)}</span>` : ''}
      </button>
      ${c.item && !c.hotel ? audioButtons(c.item, c.item.text) : ''}
    </article>`).join('')
}

function openShow(i) {
  const c = showCards[i]
  if (!c) return
  const full = document.querySelector('#show-full')
  full.querySelector('.show-big').innerHTML = esc(c.big).replace(/\n/g, '<br>')
  full.querySelector('.show-sub').textContent = c.hotel ? c.sub : ''
  full.querySelector('.show-en').textContent = c.meaning
  full.classList.toggle('long', c.big.length > 12)
  full.hidden = false
  document.body.classList.add('show-lock')
  full.querySelector('.show-close').focus()
}
function closeShow() {
  const full = document.querySelector('#show-full')
  if (!full || full.hidden) return
  full.hidden = true
  document.body.classList.remove('show-lock')
}

document.querySelector('#show-grid').addEventListener('click', (event) => {
  const b = event.target.closest('.show-open')
  if (b) openShow(Number(b.dataset.show))
})
document.querySelector('#show-full').addEventListener('click', closeShow)
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeShow() })
document.querySelector('#show-hotel').addEventListener('submit', (event) => {
  event.preventDefault()
  const name = document.querySelector('#show-hotel-name').value.trim()
  const address = document.querySelector('#show-hotel-address').value.trim()
  if (name || address) localStorage.setItem(SHOW_KEY, JSON.stringify({ name, address }))
  else localStorage.removeItem(SHOW_KEY)
  document.querySelector('#show-hotel-saved').textContent = name || address ? 'Saved. Your hotel card is first.' : 'Cleared.'
  renderShow()
})

function renderProgress() {
  const list = units()
  const language = languages[currentLanguage]
  const lessons = document.querySelector('#progress-lessons')
  if (!list) lessons.innerHTML = `<p class="progress-note">${esc(language.name)} lessons are on the way.</p>`
  else {
    const done = list.filter((u) => completed[u.id]).length
    lessons.innerHTML = `
      <p class="progress-big"><strong>${done}</strong> of ${list.length} ${esc(language.name)} lessons passed</p>
      <div class="progress-bar" role="img" aria-label="${done} of ${list.length} lessons complete"><span style="width:${(100 * done) / list.length}%"></span></div>
      <ol class="progress-lessons">${list.map((u, i) => `
        <li class="${completed[u.id] ? 'done' : ''}"><a href="#/lesson/${i + 1}"><span>${String(i + 1).padStart(2, '0')}</span>${esc(u.title)}<em>${completed[u.id] ? 'Passed' : isUnlocked(i) ? '' : 'Locked'}</em></a></li>`).join('')}
      </ol>`
  }
  const scores = quizScores()
  const taken = (list || []).map((u, i) => [u, i, scores[u.id] || []]).filter(([, , t]) => t.length)
  document.querySelector('#progress-quizzes').innerHTML = taken.length
    ? `<table class="progress-table"><thead><tr><th>Lesson</th><th>Tries</th><th>Best</th><th>Last</th><th>Result</th></tr></thead><tbody>${taken.map(([u, i, t]) => `
      <tr><td><a href="#/lesson/${i + 1}">${String(i + 1).padStart(2, '0')} ${esc(u.title)}</a></td><td>${t.length}</td><td>${bestScore(u.id)}%</td><td>${pct(t[t.length - 1])}%</td>
      <td class="${completed[u.id] ? 'pass' : 'fail'}">${completed[u.id] ? 'Passed' : 'Not yet'}</td></tr>`).join('')}</tbody></table>`
    : '<p class="progress-note">No quizzes yet. Each lesson page has a quiz at the bottom.</p>'
  const all = loadHistory()
  const chars = Object.keys(all).filter((k) => all[k].length)
  document.querySelector('#progress-writing-block').hidden = language.code !== 'zh' && !chars.length
  document.querySelector('#progress-writing-pdf').hidden = !chars.length
  document.querySelector('#progress-writing').innerHTML = chars.length
    ? `<table class="progress-table"><thead><tr><th>Character</th><th>Tries</th><th>Best</th><th>Last</th><th>Last practised</th></tr></thead><tbody>${chars.map((k) => {
      const l = all[k]
      return `<tr><td lang="zh-CN">${esc(k)}</td><td>${l.length}</td><td>${Math.max(...l.map((a) => a.acc))}%</td><td>${l[l.length - 1].acc}%</td><td>${shortDate(l[l.length - 1].t)}</td></tr>`
    }).join('')}</tbody></table>`
    : '<p class="progress-note">No characters yet. In a Mandarin lesson, press Write, choose Free write and check your writing to start your record.</p>'
}

window.addEventListener('hashchange', () => route())
route({ scroll: false })
updateLanguage(currentLanguage)
