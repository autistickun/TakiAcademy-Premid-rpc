const iframe = new iFrame()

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

iframe.on('UpdateData', async () => {
  const video = findVideo(document)
  if (video && !Number.isNaN(video.duration) && video.duration > 0) {
    iframe.send({
      duration: video.duration,
      currentTime: video.currentTime,
      paused: video.paused,
    })
  }
})
