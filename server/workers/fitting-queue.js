import Bull from 'bull'
import { createBullBoard } from '@bull-board/api'
import { BullAdapter } from '@bull-board/api/bullAdapter.js'
import { ExpressAdapter } from '@bull-board/express'
import { fitT1Relaxation, fitT2Relaxation, fitT2StarRelaxation } from '../lib/relaxation-fitter.js'
import FittingResult from '../models/FittingResult.js'
import crypto from 'crypto'

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379'

const fittingQueue = new Bull('mri-fitting', REDIS_URL, {
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 2000
    },
    removeOnComplete: 100,
    removeOnFail: 500
  },
  limiter: {
    max: 10,
    duration: 1000
  }
})

fittingQueue.process('fit-t1', async (job) => {
  const { tissueType, TE, sequenceType, cacheKey } = job.data
  const startTime = Date.now()

  const cached = await FittingResult.findByCacheKey(cacheKey)
  if (cached) {
    return { ...cached.toObject(), cached: true }
  }

  const result = fitT1Relaxation(tissueType, TE, sequenceType)
  const computeTime = Date.now() - startTime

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

  return {
    ...result,
    computeTime,
    cached: false
  }
})

fittingQueue.process('fit-t2', async (job) => {
  const { tissueType, TR, sequenceType, cacheKey } = job.data
  const startTime = Date.now()

  const cached = await FittingResult.findByCacheKey(cacheKey)
  if (cached) {
    return { ...cached.toObject(), cached: true }
  }

  const result = fitT2Relaxation(tissueType, TR, sequenceType)
  const computeTime = Date.now() - startTime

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

  return {
    ...result,
    computeTime,
    cached: false
  }
})

fittingQueue.process('fit-t2star', async (job) => {
  const { tissueType, TR, dB0_ppm, sequenceType, cacheKey } = job.data
  const startTime = Date.now()

  const cached = await FittingResult.findByCacheKey(cacheKey)
  if (cached) {
    return { ...cached.toObject(), cached: true }
  }

  const result = fitT2StarRelaxation(tissueType, TR, dB0_ppm, sequenceType)
  const computeTime = Date.now() - startTime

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

  return {
    ...result,
    computeTime,
    cached: false
  }
})

fittingQueue.on('completed', (job, result) => {
  console.log(`Job ${job.id} completed: ${job.name} for ${result.tissueType}`)
})

fittingQueue.on('failed', (job, err) => {
  console.error(`Job ${job.id} failed:`, err.message)
})

fittingQueue.on('stalled', (job) => {
  console.warn(`Job ${job.id} stalled`)
})

function generateCacheKey (fitType, params) {
  const data = JSON.stringify({ fitType, ...params })
  return crypto.createHash('md5').update(data).digest('hex')
}

async function addFitT1Job (params) {
  const cacheKey = generateCacheKey('T1', params)
  return fittingQueue.add('fit-t1', { ...params, cacheKey }, {
    priority: 10
  })
}

async function addFitT2Job (params) {
  const cacheKey = generateCacheKey('T2', params)
  return fittingQueue.add('fit-t2', { ...params, cacheKey }, {
    priority: 10
  })
}

async function addFitT2StarJob (params) {
  const cacheKey = generateCacheKey('T2star', params)
  return fittingQueue.add('fit-t2star', { ...params, cacheKey }, {
    priority: 10
  })
}

async function getJobResult (jobId) {
  const job = await fittingQueue.getJob(jobId)
  if (!job) {
    return null
  }

  const state = await job.getState()

  if (state === 'completed') {
    return {
      state: 'completed',
      result: job.returnvalue
    }
  } else if (state === 'failed') {
    return {
      state: 'failed',
      error: job.failedReason
    }
  } else {
    return {
      state
    }
  }
}

async function getQueueStats () {
  const counts = await fittingQueue.getJobCounts()
  const active = await fittingQueue.getActive()

  return {
    counts,
    activeCount: active.length,
    processing: active.map(job => ({
      id: job.id,
      name: job.name,
      data: job.data,
      progress: job.progress()
    }))
  }
}

function setupBullDashboard (app) {
  const serverAdapter = new ExpressAdapter()
  serverAdapter.setBasePath('/admin/queues')

  createBullBoard({
    queues: [new BullAdapter(fittingQueue)],
    serverAdapter
  })

  app.use('/admin/queues', serverAdapter.getRouter())
}

export {
  fittingQueue,
  addFitT1Job,
  addFitT2Job,
  addFitT2StarJob,
  getJobResult,
  getQueueStats,
  setupBullDashboard,
  generateCacheKey
}
