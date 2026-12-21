export interface PinImage {
  image: HTMLImageElement
  url: string
  distance: number
  objectUrl?: string
}

// 地图缩略图低优先级，用户点选的记录与右栏图片不进此队列。
export function createPinQueue() {
  const cache = new Map<string, Blob>()
  const running = new Map<PinImage, AbortController>()
  let pending: PinImage[] = []
  let bytes = 0
  let paused = false
  let limit = 6

  function show(pin: PinImage, blob: Blob) {
    pin.objectUrl = URL.createObjectURL(blob)
    pin.image.src = pin.objectUrl
  }

  function release(pin: PinImage) {
    running.get(pin)?.abort()
    running.delete(pin)
    if (pin.objectUrl) URL.revokeObjectURL(pin.objectUrl)
    pin.objectUrl = undefined
    pin.image.removeAttribute('src')
  }

  async function load(pin: PinImage, controller: AbortController) {
    const { signal } = controller
    try {
      const response = await fetch(pin.url, { signal, priority: 'low', referrerPolicy: 'no-referrer' })
      if (!response.ok) return
      const blob = await response.blob()
      if (signal.aborted || !blob.size) return
      show(pin, blob)
      if (!cache.has(pin.url)) {
        cache.set(pin.url, blob)
        bytes += blob.size
      }
      while (cache.size > 256 || bytes > 16 * 1024 * 1024) {
        const oldest = cache.keys().next().value!
        bytes -= cache.get(oldest)!.size
        cache.delete(oldest)
      }
    } catch {
      // 单个点位失败不阻塞其余缩略图，下次更新视野时可重试。
    } finally {
      if (running.get(pin) === controller) running.delete(pin)
      pump()
    }
  }

  function pump() {
    while (!paused && running.size < limit && pending.length) {
      const pin = pending.pop()!
      const controller = new AbortController()
      running.set(pin, controller)
      void load(pin, controller)
    }
  }

  function update(pins: Iterable<PinImage>) {
    pending = []
    for (const pin of pins) {
      if (!pin.url || pin.objectUrl || running.has(pin)) continue
      const hit = cache.get(pin.url)
      if (hit) {
        cache.delete(pin.url)
        cache.set(pin.url, hit)
        show(pin, hit)
      } else pending.push(pin)
    }
    pending.sort((a, b) => b.distance - a.distance)
    paused = false
    pump()
  }

  return {
    update, release,
    pause() { paused = true; pending = [] },
    prioritizeDetails(active: boolean) {
      limit = active ? 2 : 6
      // 主动让出连接给分页请求，较远的点位排回队列。
      if (running.size > limit) {
        const ordered = [...running.keys()].sort((a, b) => a.distance - b.distance)
        for (const pin of ordered.slice(limit)) {
          release(pin)
          if (!paused) pending.push(pin)
        }
        pending.sort((a, b) => b.distance - a.distance)
      }
      pump()
    },
    dispose(pins: Iterable<PinImage>) {
      paused = true
      pending = []
      for (const pin of pins) release(pin)
      cache.clear()
      bytes = 0
    },
  }
}
