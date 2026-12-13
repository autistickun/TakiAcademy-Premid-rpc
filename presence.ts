import { ActivityType, Assets, getTimestamps, getTimestampsFromMedia } from 'premid'

const presence = new Presence({
  clientId: '1581753690295902290',
})

const browsingTimestamp = Math.floor(Date.now() / 1000)

let iframeVideo: { duration: number, currentTime: number, paused: boolean } | null = null
let lastIframeUpdate = 0
let lastPath = ''
let lastUiCurrent = -1
let lastUiTickAt = 0

presence.on('iFrameData', (data: unknown) => {
  iframeVideo = data as { duration: number, currentTime: number, paused: boolean }
  lastIframeUpdate = Date.now()
})

window.addEventListener('beforeunload', () => {
  presence.clearActivity()
})

window.addEventListener('pagehide', () => {
  presence.clearActivity()
})

enum ActivityAssets {
  Logo = 'https://dl.xwx.tn/raw/gallery/hosted%20assets/takiacademy.png',
}

function findVideo(root: Document | ShadowRoot): HTMLVideoElement | null {
  const direct = root.querySelector('video')
  if (direct)
    return direct
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) {
      const found = findVideo(el.shadowRoot)
      if (found)
        return found
    }
  }
  return null
}

function parseTimeToSeconds(timeStr: string): number {
  const parts = timeStr.split(':').map(Number)
  if (parts.length === 2)
    return parts[0]! * 60 + parts[1]!
  if (parts.length === 3)
    return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!
  return 0
}

function getUiPlayerTime(): { currentTime: number, duration: number } | null {
  const text = document.body.innerText || ''
  const match = text.match(/\b(\d{1,2}:\d{2}(?::\d{2})?)\s*\/\s*(\d{1,2}:\d{2}(?::\d{2})?)\b/)
  if (!match)
    return null
  const currentTime = parseTimeToSeconds(match[1]!)
  const duration = parseTimeToSeconds(match[2]!)
  if (duration <= 0 || currentTime > duration)
    return null
  return { currentTime, duration }
}

function getLessonInfo(fallbackTitle: string): { title: string, subtitle: string } {
  const breadcrumbLinks = [...document.querySelectorAll('nav a, .breadcrumb a, [aria-label*="breadcrumb"] a, ol li')]
    .map(el => el.textContent?.trim())
    .filter((t): t is string => Boolean(t && t !== '>' && t !== '/'))

  if (breadcrumbLinks.length >= 3) {
    const title = breadcrumbLinks.at(-1) || fallbackTitle
    const subject = breadcrumbLinks[2] || breadcrumbLinks[1] || 'TakiAcademy'
    const chapter = breadcrumbLinks.length >= 4 ? breadcrumbLinks.at(-2) : ''
    const subtitle = chapter && chapter !== title ? `${subject} • ${chapter}` : subject
    return { title, subtitle }
  }

  return {
    title: fallbackTitle || 'Watching a Lesson',
    subtitle: 'TakiAcademy',
  }
}

presence.on('UpdateData', async () => {
  const { pathname, hostname } = document.location
  if (pathname !== lastPath) {
    lastPath = pathname
    iframeVideo = null
    lastUiCurrent = -1
    lastUiTickAt = 0
  }
  const cleanPath = pathname.replace(/^\/(ar|fr|en)(?=\/|$)/, '') || '/'

  const presenceData: PresenceData = {
    largeImageKey: ActivityAssets.Logo,
    startTimestamp: browsingTimestamp,
  }

  const isLessonRoute = cleanPath.startsWith('/subject')
    || cleanPath.includes('/cours')
    || cleanPath.includes('/course')
    || cleanPath.includes('/lesson')
    || cleanPath.includes('/lecon')
    || cleanPath.includes('/video')

  const video = findVideo(document)
  const pageTitle = document.querySelector('h1')?.textContent?.trim()
    || document.title.replace(/\s*[–|-]\s*TakiAcademy.*$/i, '').trim()

  if (video && !Number.isNaN(video.duration) && video.duration > 0) {
    const { title, subtitle } = getLessonInfo(pageTitle)
    ;(presenceData as { type?: ActivityType }).type = ActivityType.Watching
    presenceData.details = title
    presenceData.state = subtitle

    if (!video.paused) {
      const [startTimestamp, endTimestamp] = getTimestampsFromMedia(video)
      presenceData.startTimestamp = startTimestamp
      presenceData.endTimestamp = endTimestamp
      presenceData.smallImageKey = Assets.Play
      presenceData.smallImageText = 'Playing'
    }
    else {
      delete presenceData.startTimestamp
      presenceData.smallImageKey = Assets.Pause
      presenceData.smallImageText = 'Paused'
    }
  }
  else if (
    iframeVideo
    && iframeVideo.duration > 0
    && Date.now() - lastIframeUpdate < 5000
    && isLessonRoute
  ) {
    const { title, subtitle } = getLessonInfo(pageTitle)
    ;(presenceData as { type?: ActivityType }).type = ActivityType.Watching
    presenceData.details = title
    presenceData.state = subtitle

    if (!iframeVideo.paused) {
      const [startTimestamp, endTimestamp] = getTimestamps(
        Math.floor(iframeVideo.currentTime),
        Math.floor(iframeVideo.duration),
      )
      presenceData.startTimestamp = startTimestamp
      presenceData.endTimestamp = endTimestamp
      presenceData.smallImageKey = Assets.Play
      presenceData.smallImageText = 'Playing'
    }
    else {
      delete presenceData.startTimestamp
      presenceData.smallImageKey = Assets.Pause
      presenceData.smallImageText = 'Paused'
    }
  }
  else if (isLessonRoute && getUiPlayerTime()) {
    const uiTime = getUiPlayerTime()!
    if (uiTime.currentTime !== lastUiCurrent) {
      lastUiCurrent = uiTime.currentTime
      lastUiTickAt = Date.now()
    }
    const isPlaying = Date.now() - lastUiTickAt < 2500
    const { title, subtitle } = getLessonInfo(pageTitle)
    ;(presenceData as { type?: ActivityType }).type = ActivityType.Watching
    presenceData.details = title
    presenceData.state = subtitle

    if (isPlaying) {
      const [startTimestamp, endTimestamp] = getTimestamps(uiTime.currentTime, uiTime.duration)
      presenceData.startTimestamp = startTimestamp
      presenceData.endTimestamp = endTimestamp
      presenceData.smallImageKey = Assets.Play
      presenceData.smallImageText = 'Playing'
    }
    else {
      delete presenceData.startTimestamp
      presenceData.smallImageKey = Assets.Pause
      presenceData.smallImageText = 'Paused'
    }
  }
  else if (cleanPath === '/' || cleanPath === '') {
    presenceData.details = hostname.startsWith('app.') ? 'In Student Portal' : 'Browsing TakiAcademy'
    presenceData.state = 'Homepage'
  }
  else if (cleanPath.startsWith('/home')) {
    presenceData.details = 'In Student Portal'
    presenceData.state = 'Home Dashboard'
  }
  else if (cleanPath.startsWith('/subject')) {
    const { title, subtitle } = getLessonInfo(pageTitle)
    presenceData.details = 'Studying a Subject'
    presenceData.state = title !== 'Matières' ? title : subtitle
    presenceData.smallImageKey = Assets.Reading
    presenceData.smallImageText = 'Studying'
  }
  else if (cleanPath.includes('/live') || cleanPath.includes('/direct')) {
    presenceData.details = 'In a Live Session'
    presenceData.state = pageTitle || 'Live Class'
    presenceData.smallImageKey = Assets.Live
    presenceData.smallImageText = 'Live'
  }
  else if (isLessonRoute) {
    presenceData.details = 'Watching a Lesson'
    presenceData.state = pageTitle || 'Course Content'
    presenceData.smallImageKey = Assets.Reading
    presenceData.smallImageText = 'Studying'
  }
  else if (
    cleanPath.includes('/exercic')
    || cleanPath.includes('/quiz')
    || cleanPath.includes('/exam')
  ) {
    presenceData.details = 'Solving Exercises'
    presenceData.state = pageTitle || 'Practice'
    presenceData.smallImageKey = Assets.Writing
    presenceData.smallImageText = 'Practicing'
  }
  else if (
    cleanPath.includes('/offres')
    || cleanPath.includes('/offers')
    || cleanPath.includes('/pricing')
  ) {
    presenceData.details = 'Viewing Offers & Plans'
    presenceData.state = 'Subscriptions'
  }
  else if (
    cleanPath.includes('/profile')
    || cleanPath.includes('/dashboard')
    || cleanPath.includes('/student')
    || cleanPath.includes('/parent')
  ) {
    presenceData.details = 'Viewing Dashboard'
    presenceData.state = hostname.startsWith('parent') ? 'Parent Space' : 'Student Space'
  }
  else if (cleanPath.includes('/blog') || cleanPath.includes('/article')) {
    presenceData.details = 'Reading an Article'
    presenceData.state = pageTitle || 'Blog'
    presenceData.smallImageKey = Assets.Reading
    presenceData.smallImageText = 'Reading'
  }
  else if (cleanPath.includes('/search')) {
    const query = new URLSearchParams(document.location.search).get('q')
    presenceData.details = 'Searching TakiAcademy'
    presenceData.state = query ? `Query: ${query}` : 'Browsing results'
    presenceData.smallImageKey = Assets.Search
    presenceData.smallImageText = 'Searching'
  }
  else {
    presenceData.details = 'Browsing TakiAcademy'
    presenceData.state = pageTitle || 'Exploring'
  }

  presence.setActivity(presenceData)
})
