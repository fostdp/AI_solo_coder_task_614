import express from 'express'
import sqlite3 from 'sqlite3'
import cors from 'cors'
import mongoose from 'mongoose'
import path from 'path'
import { fileURLToPath } from 'url'
import {
  fitT1Relaxation,
  fitT2Relaxation,
  fitT2StarRelaxation
} from './server/lib/relaxation-fitter.js'
import { SimpleQueue, MemoryCache, generateCacheKey } from './server/workers/simple-queue.js'
import FittingResult from './server/models/FittingResult.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
const PORT = process.env.PORT || 3001

app.use(cors())
app.use(express.json())

const fittingQueue = new SimpleQueue({
  maxConcurrent: 4,
  maxCompleted: 200
})

const fittingCache = new MemoryCache({
  maxSize: 1000,
  ttl: 86400000
})

const USE_MONGODB = process.env.USE_MONGODB === 'true'
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/mri_simulation'

if (USE_MONGODB) {
  mongoose.connect(MONGODB_URI)
    .then(() => console.log('Connected to MongoDB'))
    .catch(err => {
      console.log('MongoDB not available, using memory cache only')
      console.warn(err.message)
    })
} else {
  console.log('MongoDB disabled, using memory cache only')
}

const db = new sqlite3.Database('./mri_simulator.db', (err) => {
  if (err) {
    console.error('Error opening database:', err.message)
  } else {
    console.log('Connected to SQLite database')
    initDatabase()
  }
})

function initDatabase () {
  db.run(`CREATE TABLE IF NOT EXISTS sequence_params (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tr INTEGER,
    te INTEGER,
    flip_angle INTEGER,
    sequence_type TEXT,
    b0_inhomogeneity REAL,
    tissue_type TEXT,
    signal_intensity REAL,
    t1_value INTEGER,
    t2_value INTEGER,
    t2star_value REAL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`, (err) => {
    if (err) console.log('Table already exists or error:', err.message)
  })
}

fittingQueue.process('fit-t1', async (job) => {
  const { tissueType, TE, sequenceType, cacheKey } = job.data
  const startTime = Date.now()

  const cached = fittingCache.get(cacheKey)
  if (cached) {
    return { ...cached, cached: true }
  }

  if (USE_MONGODB && mongoose.connection.readyState === 1) {
    const mongoCached = await FittingResult.findByCacheKey(cacheKey)
    if (mongoCached) {
      fittingCache.set(cacheKey, mongoCached.toObject())
      return { ...mongoCached.toObject(), cached: true }
    }
  }

  const result = fitT1Relaxation(tissueType, TE, sequenceType)
  const computeTime = Date.now() - startTime

  const fittingData = {
    ...result,
    computeTime,
    cached: false
  }

  fittingCache.set(cacheKey, fittingData)

  if (USE_MONGODB && mongoose.connection.readyState === 1) {
    try {
      const fittingResult = new FittingResult({
        fitType: 'T1',
        tissueType: result.tissueType,
        fittedValue: result.fittedValue,
        trueValue: result.trueValue,
        M0: result.M0,
        rSquared: result.rSquared,
        iterations: result.iterations,
        error: result.error,
        dataPoints: result.dataPoints,
        parameters: { TE, sequenceType },
        metadata: {
          computeTime,
          workerId: process.pid.toString()
        },
        cacheKey
      })
      await fittingResult.save()
    } catch (e) {
      console.warn('Failed to save to MongoDB:', e.message)
    }
  }

  return fittingData
})

fittingQueue.process('fit-t2', async (job) => {
  const { tissueType, TR, sequenceType, cacheKey } = job.data
  const startTime = Date.now()

  const cached = fittingCache.get(cacheKey)
  if (cached) {
    return { ...cached, cached: true }
  }

  if (USE_MONGODB && mongoose.connection.readyState === 1) {
    const mongoCached = await FittingResult.findByCacheKey(cacheKey)
    if (mongoCached) {
      fittingCache.set(cacheKey, mongoCached.toObject())
      return { ...mongoCached.toObject(), cached: true }
    }
  }

  const result = fitT2Relaxation(tissueType, TR, sequenceType)
  const computeTime = Date.now() - startTime

  const fittingData = {
    ...result,
    computeTime,
    cached: false
  }

  fittingCache.set(cacheKey, fittingData)

  if (USE_MONGODB && mongoose.connection.readyState === 1) {
    try {
      const fittingResult = new FittingResult({
        fitType: 'T2',
        tissueType: result.tissueType,
        fittedValue: result.fittedValue,
        trueValue: result.trueValue,
        M0: result.M0,
        rSquared: result.rSquared,
        iterations: result.iterations,
        error: result.error,
        dataPoints: result.dataPoints,
        parameters: { TR, sequenceType },
        metadata: {
          computeTime,
          workerId: process.pid.toString()
        },
        cacheKey
      })
      await fittingResult.save()
    } catch (e) {
      console.warn('Failed to save to MongoDB:', e.message)
    }
  }

  return fittingData
})

fittingQueue.process('fit-t2star', async (job) => {
  const { tissueType, TR, dB0_ppm, sequenceType, cacheKey } = job.data
  const startTime = Date.now()

  const cached = fittingCache.get(cacheKey)
  if (cached) {
    return { ...cached, cached: true }
  }

  if (USE_MONGODB && mongoose.connection.readyState === 1) {
    const mongoCached = await FittingResult.findByCacheKey(cacheKey)
    if (mongoCached) {
      fittingCache.set(cacheKey, mongoCached.toObject())
      return { ...mongoCached.toObject(), cached: true }
    }
  }

  const result = fitT2StarRelaxation(tissueType, TR, dB0_ppm, sequenceType)
  const computeTime = Date.now() - startTime

  const fittingData = {
    ...result,
    computeTime,
    cached: false
  }

  fittingCache.set(cacheKey, fittingData)

  if (USE_MONGODB && mongoose.connection.readyState === 1) {
    try {
      const fittingResult = new FittingResult({
        fitType: 'T2star',
        tissueType: result.tissueType,
        fittedValue: result.fittedValue,
        trueValue: result.trueValue,
        M0: result.M0,
        rSquared: result.rSquared,
        iterations: result.iterations,
        error: result.error,
        dataPoints: result.dataPoints,
        parameters: { TR, dB0_ppm, sequenceType },
        metadata: {
          computeTime,
          workerId: process.pid.toString()
        },
        cacheKey
      })
      await fittingResult.save()
    } catch (e) {
      console.warn('Failed to save to MongoDB:', e.message)
    }
  }

  return fittingData
})

fittingQueue.onComplete = (job, result) => {
  console.log(`Job ${job.id} completed: ${job.name} for ${result.tissueType}`)
}

fittingQueue.onFail = (job, err) => {
  console.error(`Job ${job.id} failed:`, err.message)
}

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    mongodb: USE_MONGODB ? (mongoose.connection.readyState === 1 ? 'connected' : 'disconnected') : 'disabled',
    cacheSize: fittingCache.size,
    queueStats: fittingQueue.getStats()
  })
})

app.get('/api/queue/stats', async (req, res) => {
  try {
    const stats = fittingQueue.getStats()
    res.json(stats)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.get('/api/fit/result/:jobId', async (req, res) => {
  try {
    const result = await fittingQueue.getJob(req.params.jobId)
    if (!result) {
      return res.status(404).json({ error: 'Job not found' })
    }
    res.json(result)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.post('/api/fit/t1', async (req, res) => {
  try {
    const { tissueType, TE, sequenceType, sync } = req.body
    const cacheKey = generateCacheKey('T1', { tissueType, TE, sequenceType })

    if (sync) {
      const startTime = Date.now()
      const result = fitT1Relaxation(tissueType, TE, sequenceType)
      return res.json({
        ...result,
        computeTime: Date.now() - startTime,
        cached: false
      })
    }

    const job = await fittingQueue.add('fit-t1', { tissueType, TE, sequenceType, cacheKey }, { priority: 10 })
    res.json({
      jobId: job.id,
      status: 'queued'
    })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.post('/api/fit/t2', async (req, res) => {
  try {
    const { tissueType, TR, sequenceType, sync } = req.body
    const cacheKey = generateCacheKey('T2', { tissueType, TR, sequenceType })

    if (sync) {
      const startTime = Date.now()
      const result = fitT2Relaxation(tissueType, TR, sequenceType)
      return res.json({
        ...result,
        computeTime: Date.now() - startTime,
        cached: false
      })
    }

    const job = await fittingQueue.add('fit-t2', { tissueType, TR, sequenceType, cacheKey }, { priority: 10 })
    res.json({
      jobId: job.id,
      status: 'queued'
    })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.post('/api/fit/t2star', async (req, res) => {
  try {
    const { tissueType, TR, dB0_ppm, sequenceType, sync } = req.body
    const cacheKey = generateCacheKey('T2star', { tissueType, TR, dB0_ppm, sequenceType })

    if (sync) {
      const startTime = Date.now()
      const result = fitT2StarRelaxation(tissueType, TR, dB0_ppm, sequenceType)
      return res.json({
        ...result,
        computeTime: Date.now() - startTime,
        cached: false
      })
    }

    const job = await fittingQueue.add('fit-t2star', { tissueType, TR, dB0_ppm, sequenceType, cacheKey }, { priority: 10 })
    res.json({
      jobId: job.id,
      status: 'queued'
    })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.post('/api/fit/t1/sync', (req, res) => {
  try {
    const { tissueType, TE, sequenceType } = req.body
    const startTime = Date.now()
    const result = fitT1Relaxation(tissueType, TE, sequenceType)
    res.json({
      ...result,
      computeTime: Date.now() - startTime,
      cached: false
    })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.post('/api/fit/t2/sync', (req, res) => {
  try {
    const { tissueType, TR, sequenceType } = req.body
    const startTime = Date.now()
    const result = fitT2Relaxation(tissueType, TR, sequenceType)
    res.json({
      ...result,
      computeTime: Date.now() - startTime,
      cached: false
    })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.post('/api/fit/t2star/sync', (req, res) => {
  try {
    const { tissueType, TR, dB0_ppm, sequenceType } = req.body
    const startTime = Date.now()
    const result = fitT2StarRelaxation(tissueType, TR, dB0_ppm, sequenceType)
    res.json({
      ...result,
      computeTime: Date.now() - startTime,
      cached: false
    })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.get('/api/cache/stats', (req, res) => {
  res.json({
    size: fittingCache.size,
    maxSize: fittingCache.maxSize,
    ttl: fittingCache.ttl
  })
})

app.delete('/api/cache/clear', (req, res) => {
  fittingCache.clear()
  res.json({ message: 'Cache cleared' })
})

app.post('/api/sequence', (req, res) => {
  const { tr, te, flip_angle = 90, sequence_type = 'SE', b0_inhomogeneity = 0.02,
          tissue_type, signal_intensity, t1_value, t2_value, t2star_value } = req.body

  db.run(`INSERT INTO sequence_params 
    (tr, te, flip_angle, sequence_type, b0_inhomogeneity, tissue_type, signal_intensity, t1_value, t2_value, t2star_value)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [tr, te, flip_angle, sequence_type, b0_inhomogeneity, tissue_type, signal_intensity, t1_value, t2_value, t2star_value],
    function (err) {
      if (err) {
        res.status(500).json({ error: err.message })
        return
      }
      res.json({ id: this.lastID, message: 'Sequence saved successfully' })
    })
})

app.get('/api/sequence', (req, res) => {
  db.all('SELECT * FROM sequence_params ORDER BY created_at DESC LIMIT 100', [], (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message })
      return
    }
    res.json(rows)
  })
})

app.get('/api/sequence/:id', (req, res) => {
  db.get('SELECT * FROM sequence_params WHERE id = ?', [req.params.id], (err, row) => {
    if (err) {
      res.status(500).json({ error: err.message })
      return
    }
    res.json(row || {})
  })
})

app.delete('/api/sequence/:id', (req, res) => {
  db.run('DELETE FROM sequence_params WHERE id = ?', [req.params.id], function (err) {
    if (err) {
      res.status(500).json({ error: err.message })
      return
    }
    res.json({ deleted: this.changes })
  })
})

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, 'dist')))
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'))
  })
}

app.use((err, req, res, next) => {
  console.error(err.stack)
  res.status(500).json({ error: 'Something broke!' })
})

app.listen(PORT, () => {
  console.log(`MRI Simulator Server running on port ${PORT}`)
  console.log(`Health check: http://localhost:${PORT}/api/health`)
})

process.on('SIGINT', () => {
  db.close()
  if (USE_MONGODB) {
    mongoose.connection.close()
  }
  process.exit(0)
})
