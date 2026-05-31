import { BlochSolver, T2StarModel, SliceProfile } from '../lib/mri_framework.js'

const solverCache = new Map()

function getSolver (T1, T2, T2star, M0) {
  const key = `${T1}-${T2}-${T2star}-${M0}`
  if (!solverCache.has(key)) {
    solverCache.set(key, new BlochSolver(T1, T2, T2star, M0))
  }
  return solverCache.get(key)
}

function runBatchSimulation (params) {
  const { tissue, TR, TE, flipAngle, sequenceType, numSteps } = params
  const t2StarModel = new T2StarModel(tissue.T2)
  const solver = new BlochSolver(tissue.T1, tissue.T2, t2StarModel.calculateT2star(), tissue.M0)

  if (sequenceType === 'SE') {
    const history = []
    const dt = TR / numSteps
    solver.reset()

    for (let step = 0; step < numSteps; step++) {
      const t = step * dt

      if (step === 0) {
        solver.applyPulse(90)
      } else if (Math.abs(t - TE / 2) < dt / 2) {
        solver.applyPulse(180)
      }

      solver.relax(dt)
      history.push({ t, ...solver.getState() })
    }

    return history
  } else {
    const history = []
    const dt = TR / numSteps
    solver.reset()

    for (let step = 0; step < numSteps; step++) {
      const t = step * dt

      if (step === 0) {
        solver.applyPulse(flipAngle)
      }

      solver.relax(dt)
      history.push({ t, ...solver.getState() })
    }

    return history
  }
}

function runParameterSweep (params) {
  const { tissue, paramType, values, fixedParams } = params
  const results = []
  const t2StarModel = new T2StarModel(tissue.T2)
  const T2star = t2StarModel.calculateT2star()

  for (const value of values) {
    let TR, TE, flipAngle, sequenceType

    if (paramType === 'TE') {
      TR = fixedParams.TR
      TE = value
      flipAngle = fixedParams.flipAngle
      sequenceType = fixedParams.sequenceType
    } else if (paramType === 'TR') {
      TR = value
      TE = fixedParams.TE
      flipAngle = fixedParams.flipAngle
      sequenceType = fixedParams.sequenceType
    } else {
      TR = fixedParams.TR
      TE = fixedParams.TE
      flipAngle = value
      sequenceType = fixedParams.sequenceType
    }

    const E1 = Math.exp(-TR / tissue.T1)
    let signal, signal_T1, signal_T2

    if (sequenceType === 'SE') {
      signal_T1 = tissue.M0 * (1 - E1)
      signal_T2 = Math.exp(-TE / tissue.T2)
      signal = signal_T1 * signal_T2
    } else {
      const alpha = flipAngle * Math.PI / 180
      signal_T1 = tissue.M0 * Math.sin(alpha) * (1 - E1) / (1 - Math.cos(alpha) * E1)
      signal_T2 = Math.exp(-TE / T2star)
      signal = signal_T1 * signal_T2
    }

    results.push({ value, signal, signal_T1, signal_T2, T2star })
  }

  return results
}

function runSliceProfileSimulation (params) {
  const { tissue, TR, TE, flipAngle, sequenceType, numPoints, range_mm } = params
  const sliceProfile = new SliceProfile(flipAngle, 5, 3, 4)
  const { profile } = sliceProfile.getFlipAngleProfile(numPoints, range_mm)

  const t2StarModel = new T2StarModel(tissue.T2)
  const T2star = t2StarModel.calculateT2star()

  return profile.map(p => {
    const effectiveFA = p.flipAngle
    const E1 = Math.exp(-TR / tissue.T1)
    let signal, signal_T1

    if (sequenceType === 'SE') {
      signal_T1 = tissue.M0 * (1 - E1) * Math.sin(effectiveFA * Math.PI / 180)
      signal = signal_T1 * Math.exp(-TE / tissue.T2)
    } else {
      const alpha = effectiveFA * Math.PI / 180
      signal_T1 = tissue.M0 * Math.sin(alpha) * (1 - E1) / (1 - Math.cos(alpha) * E1)
      signal = signal_T1 * Math.exp(-TE / T2star)
    }

    return { z: p.z, flipAngle: p.flipAngle, signal, signal_T1 }
  })
}

function runEchoTrainSimulation (params) {
  const { tissue, etl, esp, TR } = params
  const echoes = []

  for (let i = 1; i <= etl; i++) {
    const TE = i * esp
    const E1 = Math.exp(-TR / tissue.T1)
    const signal_T1 = tissue.M0 * (1 - E1)
    const signal_T2 = Math.exp(-TE / tissue.T2)
    const signal = signal_T1 * signal_T2

    echoes.push({ echoNumber: i, TE, signal, signal_T1, signal_T2 })
  }

  return echoes
}

function runHighResolutionBloch (params) {
  const { tissue, TR, TE, flipAngle, sequenceType, resolution } = params
  const numSteps = Math.floor(TR / resolution)
  const t2StarModel = new T2StarModel(tissue.T2)
  const solver = new BlochSolver(tissue.T1, tissue.T2, t2StarModel.calculateT2star(), tissue.M0)

  const history = []
  const dt = TR / numSteps
  solver.reset()

  for (let step = 0; step < numSteps; step++) {
    const t = step * dt

    if (step === 0) {
      solver.applyPulse(sequenceType === 'SE' ? 90 : flipAngle)
    } else if (sequenceType === 'SE' && Math.abs(t - TE / 2) < dt / 2) {
      solver.applyPulse(180)
    }

    solver.relax(dt)

    if (step % 10 === 0) {
      history.push({ t, ...solver.getState() })
    }
  }

  return history
}

self.onmessage = function (e) {
  const { taskId, taskType, params } = e.data

  try {
    let result

    switch (taskType) {
      case 'batch-simulation':
        result = runBatchSimulation(params)
        break

      case 'parameter-sweep':
        result = runParameterSweep(params)
        break

      case 'slice-profile':
        result = runSliceProfileSimulation(params)
        break

      case 'echo-train':
        result = runEchoTrainSimulation(params)
        break

      case 'high-res-bloch':
        result = runHighResolutionBloch(params)
        break

      default:
        throw new Error(`Unknown task type: ${taskType}`)
    }

    self.postMessage({
      taskId,
      status: 'completed',
      result
    })
  } catch (error) {
    self.postMessage({
      taskId,
      status: 'error',
      error: error.message
    })
  }
}
