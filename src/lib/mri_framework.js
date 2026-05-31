export const TISSUE_TYPES = {
  white_matter: { name: '白质', color: '#f5f5f5', T1: 790, T2: 90, M0: 1.0, T2_prime: 40 },
  gray_matter: { name: '灰质', color: '#808080', T1: 920, T2: 100, M0: 0.85, T2_prime: 45 },
  csf: { name: '脑脊液', color: '#4fc3f7', T1: 2500, T2: 2000, M0: 0.7, T2_prime: 80 },
  muscle: { name: '肌肉', color: '#8d6e63', T1: 900, T2: 50, M0: 0.9, T2_prime: 30 },
  fat: { name: '脂肪', color: '#ffcc80', T1: 250, T2: 70, M0: 1.1, T2_prime: 35 }
}

export class BlochSolver {
  constructor (T1, T2, T2star, M0 = 1.0) {
    this.T1 = T1
    this.T2 = T2
    this.T2star = T2star
    this.M0 = M0
    this.gamma = 42.58
    this.reset()
  }

  reset () {
    this.Mx = 0
    this.My = 0
    this.Mz = this.M0
    this.phase = 0
  }

  getState () {
    return {
      Mx: this.Mx,
      My: this.My,
      Mz: this.Mz,
      Mxy: Math.sqrt(this.Mx * this.Mx + this.My * this.My),
      phase: this.phase
    }
  }

  stepRK4 (dt, Bx = 0, By = 0, Bz = 0) {
    const dMx = (mx, my, mz) => this.gamma * (my * Bz - mz * By) - mx / this.T2star
    const dMy = (mx, my, mz) => this.gamma * (mz * Bx - mx * Bz) - my / this.T2star
    const dMz = (mx, my, mz) => this.gamma * (mx * By - my * Bx) + (this.M0 - mz) / this.T1

    const k1x = dMx(this.Mx, this.My, this.Mz) * dt
    const k1y = dMy(this.Mx, this.My, this.Mz) * dt
    const k1z = dMz(this.Mx, this.My, this.Mz) * dt

    const k2x = dMx(this.Mx + k1x / 2, this.My + k1y / 2, this.Mz + k1z / 2) * dt
    const k2y = dMy(this.Mx + k1x / 2, this.My + k1y / 2, this.Mz + k1z / 2) * dt
    const k2z = dMz(this.Mx + k1x / 2, this.My + k1y / 2, this.Mz + k1z / 2) * dt

    const k3x = dMx(this.Mx + k2x / 2, this.My + k2y / 2, this.Mz + k2z / 2) * dt
    const k3y = dMy(this.Mx + k2x / 2, this.My + k2y / 2, this.Mz + k2z / 2) * dt
    const k3z = dMz(this.Mx + k2x / 2, this.My + k2y / 2, this.Mz + k2z / 2) * dt

    const k4x = dMx(this.Mx + k3x, this.My + k3y, this.Mz + k3z) * dt
    const k4y = dMy(this.Mx + k3x, this.My + k3y, this.Mz + k3z) * dt
    const k4z = dMz(this.Mx + k3x, this.My + k3y, this.Mz + k3z) * dt

    this.Mx += (k1x + 2 * k2x + 2 * k3x + k4x) / 6
    this.My += (k1y + 2 * k2y + 2 * k3y + k4y) / 6
    this.Mz += (k1z + 2 * k2z + 2 * k3z + k4z) / 6
    this.phase = Math.atan2(this.My, this.Mx)
  }

  applyPulse (flipAngle, phase = 0) {
    const alpha = flipAngle * Math.PI / 180
    const phi = phase * Math.PI / 180

    const cosA = Math.cos(alpha)
    const sinA = Math.sin(alpha)
    const cosP = Math.cos(phi)
    const sinP = Math.sin(phi)

    const Mx_rot = this.Mx * cosA * cosP * cosP +
                   this.My * cosA * sinP * cosP +
                   this.Mz * sinA * cosP +
                   this.My * sinP * sinP -
                   this.Mx * sinP * sinP

    const My_rot = this.Mx * cosA * cosP * sinP +
                   this.My * cosA * sinP * sinP +
                   this.Mz * sinA * sinP +
                   this.Mx * sinP * cosP -
                   this.My * cosP * cosP

    const Mz_rot = -this.Mx * sinA * cosP -
                   this.My * sinA * sinP +
                   this.Mz * cosA

    this.Mx = Mx_rot
    this.My = My_rot
    this.Mz = Mz_rot
  }

  relax (dt) {
    const E1 = Math.exp(-dt / this.T1)
    const E2 = Math.exp(-dt / this.T2star)
    this.Mx *= E2
    this.My *= E2
    this.Mz = this.M0 + (this.Mz - this.M0) * E1
  }

  precess (dt, deltaOmega) {
    const angle = deltaOmega * dt
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const newMx = this.Mx * cos - this.My * sin
    const newMy = this.Mx * sin + this.My * cos
    this.Mx = newMx
    this.My = newMy
    this.phase += angle
  }
}

export class T2StarModel {
  constructor (T2, B0 = 3.0, dB0_ppm = 0.1, T2_prime = 40, gradientStrength = 0) {
    this.T2 = T2
    this.B0 = B0
    this.dB0_ppm = dB0_ppm
    this.T2_prime = T2_prime
    this.gradientStrength = gradientStrength
    this.gamma = 42.58
  }

  calculateT2star () {
    const deltaNu_Hz = this.gamma * this.B0 * this.dB0_ppm * 1e-6 * 1000
    const T2star_b0 = deltaNu_Hz > 0 ? 1000 / (Math.PI * 2 * deltaNu_Hz) : Infinity
    const T2star_gradient = this.gradientStrength > 0 ? 1000 / (Math.PI * this.gradientStrength) : Infinity
    const invT2star = 1 / this.T2 + 1 / this.T2_prime + 1 / T2star_b0 + 1 / T2star_gradient
    return 1 / invT2star
  }

  signalDecay (t, T2star = null) {
    const T2s = T2star || this.calculateT2star()
    return Math.exp(-t / T2s)
  }

  signalDecayFull (t, distribution = null) {
    const dist = distribution || this.generateB0Distribution()
    let sum = 0
    for (const b0Shift of dist) {
      const model = new T2StarModel(this.T2, this.B0 + b0Shift, 0, this.T2_prime)
      sum += Math.exp(-t / model.calculateT2star())
    }
    return sum / dist.length
  }

  generateB0Distribution (numPoints = 100, sigma = null) {
    const sigma_ppm = sigma || this.dB0_ppm
    const result = []
    for (let i = 0; i < numPoints; i++) {
      const u1 = Math.random()
      const u2 = Math.random()
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
      result.push(z * sigma_ppm * this.B0 * 1e-6)
    }
    return result
  }

  getT2ContributionBreakdown () {
    const deltaNu_Hz = this.gamma * this.B0 * this.dB0_ppm * 1e-6 * 1000
    const T2star_b0 = deltaNu_Hz > 0 ? 1000 / (Math.PI * 2 * deltaNu_Hz) : Infinity
    const T2star_gradient = this.gradientStrength > 0 ? 1000 / (Math.PI * this.gradientStrength) : Infinity
    const T2star_total = this.calculateT2star()

    return {
      T2: { value: this.T2, percentage: (T2star_total / this.T2) * 100 },
      T2_prime: { value: this.T2_prime, percentage: (T2star_total / this.T2_prime) * 100 },
      T2star_b0: { value: T2star_b0, percentage: (T2star_total / T2star_b0) * 100 },
      T2star_gradient: { value: T2star_gradient, percentage: (T2star_total / T2star_gradient) * 100 },
      T2star_total: T2star_total
    }
  }
}

export class SliceProfile {
  constructor (nominalFA = 90, sliceThickness = 5, numLobes = 3, tbw = 4) {
    this.nominalFA = nominalFA
    this.sliceThickness = sliceThickness
    this.numLobes = numLobes
    this.tbw = tbw
  }

  sinc (x) {
    return x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)
  }

  hanningWindow (n, total) {
    return 0.5 * (1 - Math.cos(2 * Math.PI * n / (total - 1)))
  }

  getFlipAngleProfile (numPoints = 200, range_mm = 15) {
    const result = []
    const positions = []

    for (let i = 0; i < numPoints; i++) {
      const z = (i / (numPoints - 1) - 0.5) * 2 * range_mm
      positions.push(z)

      const normalizedZ = z / (this.sliceThickness / 2)
      let profile = 0
      const numSamples = this.numLobes * 16

      for (let j = 0; j < numSamples; j++) {
        const t = (j / (numSamples - 1) - 0.5) * this.numLobes * 2
        const window = this.hanningWindow(j, numSamples)
        const sincVal = this.sinc(this.tbw * t)
        const phase = Math.PI * this.tbw * normalizedZ * t
        profile += window * sincVal * Math.cos(phase)
      }

      profile = profile / numSamples * this.numLobes
      const flipAngle = this.nominalFA * Math.abs(profile)
      result.push({ z, flipAngle })
    }

    return { positions, profile: result }
  }

  getPulseTimeDomain (numSamples = 100) {
    const waveform = []
    const times = []

    for (let i = 0; i < numSamples; i++) {
      const t = (i / (numSamples - 1) - 0.5) * this.numLobes * 2
      times.push(t)
      const window = this.hanningWindow(i, numSamples)
      const sincVal = this.sinc(this.tbw * t)
      waveform.push(window * sincVal)
    }

    return { times, waveform }
  }

  calculateUniformity () {
    const { profile } = this.getFlipAngleProfile(200, this.sliceThickness * 0.9)
    const validFAs = profile.filter(p => Math.abs(p.z) <= this.sliceThickness / 2 * 0.8).map(p => p.flipAngle)
    const meanFA = validFAs.reduce((a, b) => a + b, 0) / validFAs.length
    const variance = validFAs.reduce((acc, fa) => acc + Math.pow(fa - meanFA, 2), 0) / validFAs.length
    const stdDev = Math.sqrt(variance)
    return {
      mean: meanFA,
      stdDev,
      uniformityPercentage: (1 - stdDev / meanFA) * 100,
      min: Math.min(...validFAs),
      max: Math.max(...validFAs)
    }
  }

  getSliceThicknessFromProfile (threshold = 0.5) {
    const { profile } = this.getFlipAngleProfile(500, this.sliceThickness * 2)
    const thresholdFA = this.nominalFA * threshold
    let zMin = Infinity, zMax = -Infinity

    for (const p of profile) {
      if (p.flipAngle >= thresholdFA) {
        zMin = Math.min(zMin, p.z)
        zMax = Math.max(zMax, p.z)
      }
    }

    return zMax - zMin
  }
}

export class SequenceSimulator {
  constructor (tissueType = 'white_matter') {
    this.tissueType = tissueType
    this.tissue = TISSUE_TYPES[tissueType]
    this.t2StarModel = new T2StarModel(this.tissue.T2)
    this.blochSolver = new BlochSolver(this.tissue.T1, this.tissue.T2, this.t2StarModel.calculateT2star(), this.tissue.M0)
    this.sliceProfile = new SliceProfile()
  }

  setTissue (tissueType) {
    this.tissueType = tissueType
    this.tissue = TISSUE_TYPES[tissueType]
    this.t2StarModel = new T2StarModel(this.tissue.T2)
    this.blochSolver = new BlochSolver(this.tissue.T1, this.tissue.T2, this.t2StarModel.calculateT2star(), this.tissue.M0)
  }

  setSequenceParams (params) {
    if (params.B0 !== undefined || params.dB0_ppm !== undefined) {
      this.t2StarModel.B0 = params.B0 || this.t2StarModel.B0
      this.t2StarModel.dB0_ppm = params.dB0_ppm !== undefined ? params.dB0_ppm : this.t2StarModel.dB0_ppm
      this.blochSolver.T2star = this.t2StarModel.calculateT2star()
    }
    if (params.flipAngle !== undefined) {
      this.sliceProfile.nominalFA = params.flipAngle
    }
  }

  calculateSignalIntensities (TR, TE, flipAngle = 90, sequenceType = 'SE') {
    const T1 = this.tissue.T1
    const T2 = this.tissue.T2
    const T2star = this.t2StarModel.calculateT2star()
    const M0 = this.tissue.M0

    if (sequenceType === 'SE') {
      const signal_T1 = M0 * (1 - Math.exp(-TR / T1))
      const signal_T2 = Math.exp(-TE / T2)
      const signal = signal_T1 * signal_T2
      return { signal, signal_T1, signal_T2, T2star, T1, T2, M0 }
    } else {
      const alpha = flipAngle * Math.PI / 180
      const E1 = Math.exp(-TR / T1)
      const signal_T1 = M0 * Math.sin(alpha) * (1 - E1) / (1 - Math.cos(alpha) * E1)
      const signal_T2star = Math.exp(-TE / T2star)
      const signal = signal_T1 * signal_T2star
      return { signal, signal_T1, signal_T2star, T2star, T1, T2, M0 }
    }
  }

  simulateSpinEcho (TR, TE, numSteps = 100) {
    const history = []
    const dt = TR / numSteps

    this.blochSolver.reset()

    for (let step = 0; step < numSteps; step++) {
      const t = step * dt

      if (step === 0) {
        this.blochSolver.applyPulse(90)
      } else if (Math.abs(t - TE / 2) < dt / 2) {
        this.blochSolver.applyPulse(180)
      }

      this.blochSolver.relax(dt)
      history.push({ t, ...this.blochSolver.getState() })
    }

    return history
  }

  simulateGradientEcho (TR, TE, flipAngle, numSteps = 100) {
    const history = []
    const dt = TR / numSteps

    this.blochSolver.reset()

    for (let step = 0; step < numSteps; step++) {
      const t = step * dt

      if (step === 0) {
        this.blochSolver.applyPulse(flipAngle)
      }

      this.blochSolver.relax(dt)
      history.push({ t, ...this.blochSolver.getState() })
    }

    return history
  }

  exportSignalToTE (TEArray, TR, flipAngle = 90, sequenceType = 'SE') {
    return TEArray.map(TE => {
      const result = this.calculateSignalIntensities(TR, TE, flipAngle, sequenceType)
      return { TE, ...result }
    })
  }

  exportSignalToTR (TRArray, TE, flipAngle = 90, sequenceType = 'SE') {
    return TRArray.map(TR => {
      const result = this.calculateSignalIntensities(TR, TE, flipAngle, sequenceType)
      return { TR, ...result }
    })
  }

  generateEchoTrain (etl = 16, esp = 10, TR = 3000) {
    const echoes = []
    for (let i = 1; i <= etl; i++) {
      const TE = i * esp
      const result = this.calculateSignalIntensities(TR, TE, 90, 'SE')
      echoes.push({ echoNumber: i, TE, ...result })
    }
    return echoes
  }

  getSliceProfileIntensities (TR, TE, flipAngle = 90, sequenceType = 'SE') {
    const { profile } = this.sliceProfile.getFlipAngleProfile()
    return profile.map(p => {
      const effectiveFA = p.flipAngle
      const result = this.calculateSignalIntensities(TR, TE, effectiveFA, sequenceType)
      return { z: p.z, flipAngle: p.flipAngle, signal: result.signal, signal_T1: result.signal_T1 }
    })
  }
}
