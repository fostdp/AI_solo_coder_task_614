import {
  fitT1Relaxation,
  fitT2Relaxation,
  fitT2StarRelaxation,
  TISSUE_TYPES,
  fitExponentialDecay,
  linearRegression
} from './server/lib/relaxation-fitter.js'

let passed = 0
let failed = 0

function assertApprox (actual, expected, tolerance, message) {
  const diff = Math.abs(actual - expected)
  if (diff <= tolerance) {
    console.log(`✓ ${message}`)
    console.log(`  Expected: ${expected.toFixed(4)}, Actual: ${actual.toFixed(4)}, Diff: ${diff.toFixed(4)}`)
    passed++
  } else {
    console.log(`✗ ${message}`)
    console.log(`  Expected: ${expected.toFixed(4)}, Actual: ${actual.toFixed(4)}, Diff: ${diff.toFixed(4)}`)
    failed++
  }
}

function assertTrue (condition, message) {
  if (condition) {
    console.log(`✓ ${message}`)
    passed++
  } else {
    console.log(`✗ ${message}`)
    failed++
  }
}

console.log('='.repeat(60))
console.log('测试弛豫时间拟合算法')
console.log('='.repeat(60))

console.log('\n1. 测试线性回归:')
const x = [1, 2, 3, 4, 5]
const y = [2, 4, 6, 8, 10]
const lr = linearRegression(x, y)
assertApprox(lr.slope, 2.0, 0.01, '斜率正确')
assertApprox(lr.intercept, 0.0, 0.01, '截距正确')
assertApprox(lr.rSquared, 1.0, 0.001, 'R² = 1.0')

console.log('\n2. 测试指数衰减拟合:')
const decayX = [10, 50, 100, 200, 300, 400]
const decayY = decayX.map(t => Math.exp(-t / 100))
const decayFit = fitExponentialDecay(decayX, decayY)
assertApprox(decayFit.T, 100, 5, 'T2 拟合值接近 100 ms')
assertApprox(decayFit.M0, 1.0, 0.1, 'M0 拟合值接近 1.0')
assertTrue(decayFit.rSquared > 0.99, `R² > 0.99 (${decayFit.rSquared.toFixed(4)})`)

console.log('\n3. 测试 T1 弛豫拟合 (所有组织):')
for (const [tissueType, tissue] of Object.entries(TISSUE_TYPES)) {
  const startTime = performance.now()
  const result = fitT1Relaxation(tissueType, 100, 'SE')
  const computeTime = performance.now() - startTime

  console.log(`\n  ${tissue.name}:`)
  const accuracy = Math.abs(result.fittedValue - result.trueValue) / result.trueValue * 100
  assertApprox(result.fittedValue, tissue.T1, tissue.T1 * 0.15,
    `${tissue.name} T1 拟合 (${result.fittedValue.toFixed(0)} vs ${tissue.T1})`)
  assertTrue(result.rSquared > 0.95, `  R² > 0.95 (${result.rSquared.toFixed(4)})`)
  console.log(`  精度: ${accuracy.toFixed(1)}%, 计算耗时: ${computeTime.toFixed(2)} ms`)
}

console.log('\n4. 测试 T2 弛豫拟合 (所有组织):')
for (const [tissueType, tissue] of Object.entries(TISSUE_TYPES)) {
  const startTime = performance.now()
  const result = fitT2Relaxation(tissueType, 1000, 'SE')
  const computeTime = performance.now() - startTime

  console.log(`\n  ${tissue.name}:`)
  const accuracy = Math.abs(result.fittedValue - result.trueValue) / result.trueValue * 100
  assertApprox(result.fittedValue, tissue.T2, tissue.T2 * 0.15,
    `${tissue.name} T2 拟合 (${result.fittedValue.toFixed(0)} vs ${tissue.T2})`)
  assertTrue(result.rSquared > 0.95, `  R² > 0.95 (${result.rSquared.toFixed(4)})`)
  console.log(`  精度: ${accuracy.toFixed(1)}%, 计算耗时: ${computeTime.toFixed(2)} ms`)
}

console.log('\n5. 测试 T2* 弛豫拟合 (不同 B0 不均匀性):')
const dB0Values = [0.05, 0.1, 0.2, 0.5]
for (const dB0 of dB0Values) {
  const startTime = performance.now()
  const result = fitT2StarRelaxation('white_matter', 1000, dB0, 'GRE')
  const computeTime = performance.now() - startTime

  console.log(`\n  dB0 = ${dB0} ppm:`)
  assertTrue(result.fittedValue > 0, `T2* > 0 (${result.fittedValue.toFixed(1)} ms)`)
  assertTrue(result.fittedValue < TISSUE_TYPES.white_matter.T2,
    `T2* < T2 (${result.fittedValue.toFixed(1)} < ${TISSUE_TYPES.white_matter.T2})`)
  assertTrue(result.rSquared > 0.90, `  R² > 0.90 (${result.rSquared.toFixed(4)})`)
  console.log(`  真实 T2*: ${result.trueValue.toFixed(1)} ms, 拟合: ${result.fittedValue.toFixed(1)} ms`)
  console.log(`  计算耗时: ${computeTime.toFixed(2)} ms`)
}

console.log('\n6. 测试拟合精度:')
const tissue = 'white_matter'
const t1Result = fitT1Relaxation(tissue, 100, 'SE')
const t2Result = fitT2Relaxation(tissue, 1000, 'SE')

const t1Accuracy = Math.abs(t1Result.fittedValue - t1Result.trueValue) / t1Result.trueValue * 100
const t2Accuracy = Math.abs(t2Result.fittedValue - t2Result.trueValue) / t2Result.trueValue * 100

assertTrue(t1Accuracy < 15, `T1 拟合精度 < 15% (${t1Accuracy.toFixed(2)}%)`)
assertTrue(t2Accuracy < 15, `T2 拟合精度 < 15% (${t2Accuracy.toFixed(2)}%)`)

console.log('\n' + '='.repeat(60))
console.log(`测试完成: ${passed} 通过, ${failed} 失败`)
console.log(`通过率: ${(passed / (passed + failed) * 100).toFixed(1)}%`)
console.log('='.repeat(60))

if (failed > 0) {
  process.exit(1)
}
