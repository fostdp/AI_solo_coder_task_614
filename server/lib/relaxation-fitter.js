const TISSUE_TYPES = {
  white_matter: { name: '白质', color: '#f5f5f5', T1: 790, T2: 90, M0: 1.0, T2_prime: 40 },
  gray_matter: { name: '灰质', color: '#808080', T1: 920, T2: 100, M0: 0.85, T2_prime: 45 },
  csf: { name: '脑脊液', color: '#4fc3f7', T1: 2500, T2: 2000, M0: 0.7, T2_prime: 80 },
  muscle: { name: '肌肉', color: '#8d6e63', T1: 900, T2: 50, M0: 0.9, T2_prime: 30 },
  fat: { name: '脂肪', color: '#ffcc80', T1: 250, T2: 70, M0: 1.1, T2_prime: 35 }
}

function linearRegression (x, y) {
  const n = x.length
  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0

  for (let i = 0; i < n; i++) {
    sumX += x[i]
    sumY += y[i]
    sumXY += x[i] * y[i]
    sumX2 += x[i] * x[i]
  }

  const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX)
  const intercept = (sumY - slope * sumX) / n

  let ssTotal = 0, ssResidual = 0
  const yMean = sumY / n

  for (let i = 0; i < n; i++) {
    const yPred = slope * x[i] + intercept
    ssTotal += (y[i] - yMean) ** 2
    ssResidual += (y[i] - yPred) ** 2
  }

  const rSquared = ssTotal > 0 ? 1 - ssResidual / ssTotal : 1

  return { slope, intercept, rSquared }
}

function fitExponentialDecay (xData, yData) {
  const filtered = xData.map((x, i) => ({ x, y: yData[i] }))
    .filter(p => p.y > 1e-10)

  if (filtered.length < 3) {
    return { M0: 0, T: 0, rSquared: 0, iterations: 0 }
  }

  const logY = filtered.map(p => Math.log(p.y))
  const x = filtered.map(p => p.x)

  const lr = linearRegression(x, logY)

  const M0 = Math.exp(lr.intercept)
  const T = -1 / lr.slope

  return {
    M0,
    T,
    rSquared: lr.rSquared,
    iterations: 1
  }
}

function fitT1Recovery (xData, yData) {
  if (xData.length < 3) {
    return { M0: 0, T1: 0, rSquared: 0, iterations: 0 }
  }

  const maxY = Math.max(...yData)
  const minY = Math.min(...yData)
  const rangeY = maxY - minY

  const filtered = xData.map((x, i) => ({ x, y: yData[i] }))
    .filter(p => p.y > minY + 0.05 * rangeY && p.y < maxY - 0.05 * rangeY)

  if (filtered.length < 3) {
    return { M0: maxY, T1: xData[Math.floor(xData.length / 2)], rSquared: 0.5, iterations: 0 }
  }

  const M0_est = maxY
  const yTransformed = filtered.map(p => Math.log(M0_est - p.y))
  const x = filtered.map(p => p.x)

  const lr = linearRegression(x, yTransformed)

  const T1 = -1 / lr.slope
  const M0_calc = Math.exp(lr.intercept) + M0_est
  const M0 = M0_est

  let ssTotal = 0, ssResidual = 0
  const yMean = yData.reduce((a, b) => a + b, 0) / yData.length

  for (let i = 0; i < xData.length; i++) {
    const yPred = M0 * (1 - Math.exp(-xData[i] / T1))
    ssTotal += (yData[i] - yMean) ** 2
    ssResidual += (yData[i] - yPred) ** 2
  }

  const rSquared = ssTotal > 0 ? 1 - ssResidual / ssTotal : 1

  return {
    M0,
    T1,
    rSquared,
    iterations: 1
  }
}

function generateT1RecoveryData (tissue, TE, sequenceType, numPoints = 50) {
  const maxTR = Math.max(10000, tissue.T1 * 5)
  const TRValues = Array.from({ length: numPoints }, (_, i) => 50 + i * (maxTR - 50) / (numPoints - 1))
  const data = TRValues.map(TR => {
    const E1 = Math.exp(-TR / tissue.T1)
    const signal = tissue.M0 * (1 - E1) * Math.exp(-TE / tissue.T2)
    return { x: TR, y: signal }
  })
  return data
}

function generateT2DecayData (tissue, TR, sequenceType, numPoints = 30) {
  const TEValues = Array.from({ length: numPoints }, (_, i) => 5 + i * 15)
  const data = TEValues.map(TE => {
    const E1 = Math.exp(-TR / tissue.T1)
    const signal = tissue.M0 * (1 - E1) * Math.exp(-TE / tissue.T2)
    return { x: TE, y: signal }
  })
  return data
}

function generateT2StarDecayData (tissue, TR, dB0_ppm, sequenceType, numPoints = 30) {
  const gamma = 42.58
  const B0 = 3.0
  const deltaNu_Hz = gamma * B0 * dB0_ppm * 1e-6 * 1000
  const T2star_b0 = deltaNu_Hz > 0 ? 1000 / (Math.PI * 2 * deltaNu_Hz) : Infinity
  const invT2star = 1 / tissue.T2 + 1 / tissue.T2_prime + 1 / T2star_b0
  const T2star = 1 / invT2star

  const TEValues = Array.from({ length: numPoints }, (_, i) => 2 + i * 8)
  const data = TEValues.map(TE => {
    const E1 = Math.exp(-TR / tissue.T1)
    const signal = tissue.M0 * (1 - E1) * Math.sin(90 * Math.PI / 180) * Math.exp(-TE / T2star)
    return { x: TE, y: signal }
  })
  return data
}

function fitT1Relaxation (tissueType, TE, sequenceType) {
  const tissue = TISSUE_TYPES[tissueType]
  const data = generateT1RecoveryData(tissue, TE, sequenceType)
  const xData = data.map(d => d.x)
  const yData = data.map(d => d.y)

  const result = fitT1Recovery(xData, yData)

  const scalingFactor = Math.exp(-TE / tissue.T2)

  return {
    tissueType,
    fittedValue: result.T1,
    trueValue: tissue.T1,
    M0: result.M0 / scalingFactor,
    rSquared: result.rSquared,
    iterations: result.iterations,
    error: 0,
    dataPoints: data.length
  }
}

function fitT2Relaxation (tissueType, TR, sequenceType) {
  const tissue = TISSUE_TYPES[tissueType]
  const data = generateT2DecayData(tissue, TR, sequenceType)
  const xData = data.map(d => d.x)
  const yData = data.map(d => d.y)

  const result = fitExponentialDecay(xData, yData)

  return {
    tissueType,
    fittedValue: result.T,
    trueValue: tissue.T2,
    M0: result.M0,
    rSquared: result.rSquared,
    iterations: result.iterations,
    error: 0,
    dataPoints: data.length
  }
}

function fitT2StarRelaxation (tissueType, TR, dB0_ppm, sequenceType) {
  const tissue = TISSUE_TYPES[tissueType]
  const data = generateT2StarDecayData(tissue, TR, dB0_ppm, sequenceType)
  const xData = data.map(d => d.x)
  const yData = data.map(d => d.y)

  const gamma = 42.58
  const B0 = 3.0
  const deltaNu_Hz = gamma * B0 * dB0_ppm * 1e-6 * 1000
  const T2star_b0 = deltaNu_Hz > 0 ? 1000 / (Math.PI * 2 * deltaNu_Hz) : Infinity
  const invT2star = 1 / tissue.T2 + 1 / tissue.T2_prime + 1 / T2star_b0
  const trueT2star = 1 / invT2star

  const result = fitExponentialDecay(xData, yData)

  return {
    tissueType,
    fittedValue: result.T,
    trueValue: trueT2star,
    M0: result.M0,
    rSquared: result.rSquared,
    iterations: result.iterations,
    error: 0,
    dataPoints: data.length,
    T2: tissue.T2,
    T2_prime: tissue.T2_prime
  }
}

export {
  TISSUE_TYPES,
  fitT1Relaxation,
  fitT2Relaxation,
  fitT2StarRelaxation,
  generateT1RecoveryData,
  generateT2DecayData,
  generateT2StarDecayData,
  fitExponentialDecay,
  fitT1Recovery,
  linearRegression
}
