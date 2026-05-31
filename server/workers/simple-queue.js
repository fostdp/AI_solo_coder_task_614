import crypto from 'crypto'

class SimpleQueue {
  constructor (options = {}) {
    this.queue = []
    this.processing = new Map()
    this.completed = new Map()
    this.failed = new Map()
    this.maxConcurrent = options.maxConcurrent || 4
    this.maxCompleted = options.maxCompleted || 100
    this.isProcessing = false
    this.handlers = new Map()
  }

  process (name, handler) {
    this.handlers.set(name, handler)
  }

  async add (name, data, options = {}) {
    const job = {
      id: Date.now() + Math.random().toString(36).substr(2, 9),
      name,
      data,
      priority: options.priority || 10,
      timestamp: Date.now(),
      attempts: 0,
      maxAttempts: options.attempts || 3
    }

    this.queue.push(job)
    this.queue.sort((a, b) => a.priority - b.priority)

    setImmediate(() => this.run())

    return { id: job.id }
  }

  async run () {
    if (this.isProcessing) return
    if (this.processing.size >= this.maxConcurrent) return
    if (this.queue.length === 0) return

    this.isProcessing = true

    while (this.queue.length > 0 && this.processing.size < this.maxConcurrent) {
      const job = this.queue.shift()
      this.processJob(job)
    }

    this.isProcessing = false
  }

  async processJob (job) {
    const handler = this.handlers.get(job.name)
    if (!handler) {
      this.markFailed(job, new Error(`No handler for job type: ${job.name}`))
      return
    }

    this.processing.set(job.id, job)

    try {
      const result = await handler(job)
      this.markCompleted(job, result)
    } catch (error) {
      job.attempts++
      if (job.attempts < job.maxAttempts) {
        this.queue.push(job)
      } else {
        this.markFailed(job, error)
      }
    } finally {
      this.processing.delete(job.id)
      setImmediate(() => this.run())
    }
  }

  markCompleted (job, result) {
    job.completedAt = Date.now()
    job.result = result
    this.completed.set(job.id, job)

    if (this.completed.size > this.maxCompleted) {
      const oldestKey = this.completed.keys().next().value
      this.completed.delete(oldestKey)
    }

    if (this.onComplete) {
      this.onComplete(job, result)
    }
  }

  markFailed (job, error) {
    job.failedAt = Date.now()
    job.error = error.message
    this.failed.set(job.id, job)

    if (this.failed.size > 500) {
      const oldestKey = this.failed.keys().next().value
      this.failed.delete(oldestKey)
    }

    if (this.onFail) {
      this.onFail(job, error)
    }
  }

  async getJob (id) {
    if (this.completed.has(id)) {
      const job = this.completed.get(id)
      return {
        state: 'completed',
        result: job.result
      }
    }
    if (this.failed.has(id)) {
      const job = this.failed.get(id)
      return {
        state: 'failed',
        error: job.error
      }
    }
    if (this.processing.has(id)) {
      return { state: 'processing' }
    }
    const queued = this.queue.find(j => j.id === id)
    if (queued) {
      return { state: 'queued' }
    }
    return null
  }

  getStats () {
    return {
      counts: {
        queued: this.queue.length,
        processing: this.processing.size,
        completed: this.completed.size,
        failed: this.failed.size
      }
    }
  }
}

class MemoryCache {
  constructor (options = {}) {
    this.cache = new Map()
    this.maxSize = options.maxSize || 1000
    this.ttl = options.ttl || 86400000
  }

  set (key, value, ttl = this.ttl) {
    const entry = {
      value,
      expiresAt: Date.now() + ttl
    }
    this.cache.set(key, entry)

    if (this.cache.size > this.maxSize) {
      const oldestKey = this.cache.keys().next().value
      this.cache.delete(oldestKey)
    }
  }

  get (key) {
    const entry = this.cache.get(key)
    if (!entry) return null

    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key)
      return null
    }

    return entry.value
  }

  has (key) {
    return this.get(key) !== null
  }

  delete (key) {
    return this.cache.delete(key)
  }

  clear () {
    this.cache.clear()
  }

  get size () {
    this.cleanup()
    return this.cache.size
  }

  cleanup () {
    const now = Date.now()
    for (const [key, entry] of this.cache) {
      if (now > entry.expiresAt) {
        this.cache.delete(key)
      }
    }
  }
}

function generateCacheKey (fitType, params) {
  const data = JSON.stringify({ fitType, ...params })
  return crypto.createHash('md5').update(data).digest('hex')
}

export {
  SimpleQueue,
  MemoryCache,
  generateCacheKey
}
