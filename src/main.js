import { SequenceSimulator, TISSUE_TYPES, T2StarModel } from './lib/mri_framework.js'

class MRIApp {
  constructor () {
    this.simulator = new SequenceSimulator('white_matter')
    this.currentTissue = 'white_matter'
    this.sequenceType = 'SE'
    this.TR = 1000
    this.TE = 100
    this.flipAngle = 90
    this.dB0_ppm = 0.1
    this.exportMode = 'TE'
    this.isPlaying = false
    this.animationTime = 0
    this.animationFrame = null
    this.worker = null
    this.workerTasks = new Map()
    this.taskIdCounter = 0

    this.init()
  }

  init () {
    this.initWorker()
    this.initCanvases()
    this.initEventListeners()
    this.updateUI()
    this.drawAll()
  }

  initWorker () {
    try {
      this.worker = new Worker(new URL('./workers/mri-simulator.worker.js', import.meta.url), { type: 'module' })
      this.worker.onmessage = (e) => this.handleWorkerMessage(e)
      this.worker.onerror = (error) => console.error('Worker error:', error)
    } catch (e) {
      console.warn('Web Worker not available, using main thread:', e)
    }
  }

  handleWorkerMessage (e) {
    const { taskId, status, result, error } = e.data
    const task = this.workerTasks.get(taskId)
    if (task) {
      if (status === 'completed') {
        task.resolve(result)
      } else {
        task.reject(new Error(error))
      }
      this.workerTasks.delete(taskId)
    }
  }

  async runWorkerTask (taskType, params) {
    if (!this.worker) {
      return this.fallbackSimulation(taskType, params)
    }

    return new Promise((resolve, reject) => {
      const taskId = ++this.taskIdCounter
      this.workerTasks.set(taskId, { resolve, reject })
      this.worker.postMessage({ taskId, taskType, params })
    })
  }

  fallbackSimulation (taskType, params) {
    if (taskType === 'parameter-sweep') {
      const results = []
      const { tissue, paramType, values, fixedParams } = params
      const t2StarModel = new T2StarModel(tissue.T2, 3.0, this.dB0_ppm)
      const T2star = t2StarModel.calculateT2star()

      for (const value of values) {
        let TR, TE, flipAngle
        if (paramType === 'TE') {
          TR = fixedParams.TR
          TE = value
          flipAngle = fixedParams.flipAngle
        } else {
          TR = value
          TE = fixedParams.TE
          flipAngle = fixedParams.flipAngle
        }

        const E1 = Math.exp(-TR / tissue.T1)
        let signal, signal_T1, signal_T2

        if (this.sequenceType === 'SE') {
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
    return []
  }

  initCanvases () {
    this.canvases = {
      tissue: document.getElementById('tissue-canvas'),
      pulse: document.getElementById('pulse-canvas'),
      slice: document.getElementById('slice-canvas'),
      longitudinal: document.getElementById('longitudinal-canvas'),
      transverse: document.getElementById('transverse-canvas'),
      signalExport: document.getElementById('signal-export-canvas')
    }

    this.ctx = {}
    for (const [key, canvas] of Object.entries(this.canvases)) {
      this.ctx[key] = canvas.getContext('2d')
    }
  }

  initEventListeners () {
    document.getElementById('tr').addEventListener('input', (e) => {
      this.TR = parseInt(e.target.value)
      document.getElementById('tr-value').textContent = this.TR
      this.updateUI()
      this.drawAll()
    })

    document.getElementById('te').addEventListener('input', (e) => {
      this.TE = parseInt(e.target.value)
      document.getElementById('te-value').textContent = this.TE
      this.updateUI()
      this.drawAll()
    })

    document.getElementById('flip-angle').addEventListener('input', (e) => {
      this.flipAngle = parseInt(e.target.value)
      document.getElementById('fa-value').textContent = this.flipAngle
      this.simulator.setSequenceParams({ flipAngle: this.flipAngle })
      this.updateUI()
      this.drawAll()
    })

    document.getElementById('b0-ppm').addEventListener('input', (e) => {
      this.dB0_ppm = parseFloat(e.target.value)
      document.getElementById('b0-value').textContent = this.dB0_ppm.toFixed(2)
      this.simulator.setSequenceParams({ dB0_ppm: this.dB0_ppm })
      this.updateUI()
      this.drawAll()
    })

    document.getElementById('btn-se').addEventListener('click', () => this.setSequenceType('SE'))
    document.getElementById('btn-gre').addEventListener('click', () => this.setSequenceType('GRE'))

    document.querySelectorAll('.tissue-btn').forEach(btn => {
      btn.addEventListener('click', () => this.setTissue(btn.dataset.tissue))
    })

    document.getElementById('btn-play').addEventListener('click', () => this.play())
    document.getElementById('btn-pause').addEventListener('click', () => this.pause())
    document.getElementById('btn-reset').addEventListener('click', () => this.reset())

    document.getElementById('btn-export-te').addEventListener('click', () => this.exportTECurve())
    document.getElementById('btn-export-tr').addEventListener('click', () => this.exportTRCurve())

    document.getElementById('btn-mode-te').addEventListener('click', () => this.setExportMode('TE'))
    document.getElementById('btn-mode-tr').addEventListener('click', () => this.setExportMode('TR'))

    document.getElementById('btn-fit-t1').addEventListener('click', () => this.fitT1())
    document.getElementById('btn-fit-t2').addEventListener('click', () => this.fitT2())
    document.getElementById('btn-fit-t2star').addEventListener('click', () => this.fitT2star())

    document.getElementById('btn-save').addEventListener('click', () => this.saveSnapshot())
  }

  setSequenceType (type) {
    this.sequenceType = type
    document.querySelectorAll('.seq-btn').forEach(btn => btn.classList.remove('active'))
    document.getElementById(type === 'SE' ? 'btn-se' : 'btn-gre').classList.add('active')
    this.updateUI()
    this.drawAll()
  }

  setTissue (tissue) {
    this.currentTissue = tissue
    this.simulator.setTissue(tissue)
    document.querySelectorAll('.tissue-btn').forEach(btn => btn.classList.remove('active'))
    document.querySelector(`[data-tissue="${tissue}"]`).classList.add('active')
    this.updateUI()
    this.drawAll()
  }

  setExportMode (mode) {
    this.exportMode = mode
    document.querySelectorAll('.mode-btn').forEach(btn => btn.classList.remove('active'))
    document.getElementById(mode === 'TE' ? 'btn-mode-te' : 'btn-mode-tr').classList.add('active')
    document.getElementById('export-mode-label').textContent = `(${mode}曲线)`
    this.drawSignalExport()
  }

  updateUI () {
    const tissue = TISSUE_TYPES[this.currentTissue]
    const result = this.simulator.calculateSignalIntensities(this.TR, this.TE, this.flipAngle, this.sequenceType)

    document.getElementById('tissue-info').innerHTML = `
      <p><strong>${tissue.name}</strong></p>
      <p>T1: ${tissue.T1} ms</p>
      <p>T2: ${tissue.T2} ms</p>
      <p>T2*: ${result.T2star.toFixed(1)} ms</p>
      <p>信号强度: ${(result.signal * 100).toFixed(1)}%</p>
    `

    const uniformity = this.simulator.sliceProfile.calculateUniformity()
    document.getElementById('slice-info').innerHTML = `
      <p>均匀性: ${uniformity.uniformityPercentage.toFixed(1)}%</p>
      <p>平均FA: ${uniformity.mean.toFixed(1)}°</p>
      <p>范围: ${uniformity.min.toFixed(1)}° - ${uniformity.max.toFixed(1)}°</p>
    `
  }

  drawAll () {
    this.drawTissueSample()
    this.drawPulseSequence()
    this.drawSliceProfile()
    this.drawLongitudinalMagnetization()
    this.drawTransverseMagnetization()
    this.drawSignalExport()
  }

  drawTissueSample () {
    const ctx = this.ctx.tissue
    const canvas = this.canvases.tissue
    const tissue = TISSUE_TYPES[this.currentTissue]
    const result = this.simulator.calculateSignalIntensities(this.TR, this.TE, this.flipAngle, this.sequenceType)

    ctx.clearRect(0, 0, canvas.width, canvas.height)

    const centerX = canvas.width / 2
    const centerY = canvas.height / 2

    ctx.beginPath()
    ctx.arc(centerX, centerY, 70, 0, Math.PI * 2)
    ctx.fillStyle = tissue.color
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'
    ctx.lineWidth = 2
    ctx.stroke()

    const signalIntensity = result.signal
    ctx.beginPath()
    ctx.arc(centerX, centerY, 70, -Math.PI / 2, -Math.PI / 2 + signalIntensity * Math.PI * 2)
    ctx.strokeStyle = signalIntensity > 0.5 ? '#38ef7d' : '#ff6b6b'
    ctx.lineWidth = 6
    ctx.stroke()

    ctx.fillStyle = '#fff'
    ctx.font = 'bold 16px Arial'
    ctx.textAlign = 'center'
    ctx.fillText(`${(signalIntensity * 100).toFixed(0)}%`, centerX, centerY + 5)
  }

  drawPulseSequence () {
    const ctx = this.ctx.pulse
    const canvas = this.canvases.pulse

    ctx.clearRect(0, 0, canvas.width, canvas.height)

    const padding = 40
    const plotWidth = canvas.width - padding * 2
    const plotHeight = canvas.height - padding * 2

    ctx.strokeStyle = 'rgba(0, 212, 255, 0.2)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(padding, padding + plotHeight)
    ctx.lineTo(padding + plotWidth, padding + plotHeight)
    ctx.stroke()

    const trRatio = this.TR / 5000
    const teRatio = this.TE / this.TR

    ctx.fillStyle = '#00d4ff'
    const pulse90Width = 20
    ctx.fillRect(padding, padding, pulse90Width, plotHeight * 0.4)

    if (this.sequenceType === 'SE') {
      ctx.fillStyle = '#ff6b6b'
      const pulse180X = padding + plotWidth * teRatio / 2
      ctx.fillRect(pulse180X, padding, pulse90Width, plotHeight * 0.8)
    }

    ctx.fillStyle = '#38ef7d'
    const echoX = padding + plotWidth * teRatio
    ctx.beginPath()
    ctx.arc(echoX, padding + plotHeight * 0.6, 8, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = '#888'
    ctx.font = '11px Arial'
    ctx.fillText(`TR: ${this.TR}ms`, padding, canvas.height - 10)
    ctx.fillText(`TE: ${this.TE}ms`, echoX, canvas.height - 10)

    if (this.sequenceType === 'GRE') {
      ctx.fillStyle = '#ff6b6b'
      ctx.font = 'bold 12px Arial'
      ctx.fillText(`FA: ${this.flipAngle}°`, padding, padding - 10)
    }
  }

  drawSliceProfile () {
    const ctx = this.ctx.slice
    const canvas = this.canvases.slice
    const profileData = this.simulator.getSliceProfileIntensities(this.TR, this.TE, this.flipAngle, this.sequenceType)

    ctx.clearRect(0, 0, canvas.width, canvas.height)

    const padding = 30
    const plotWidth = canvas.width - padding * 2
    const plotHeight = canvas.height - padding * 2

    ctx.strokeStyle = 'rgba(255,255,255,0.1)'
    ctx.beginPath()
    ctx.moveTo(padding, padding)
    ctx.lineTo(padding, padding + plotHeight)
    ctx.lineTo(padding + plotWidth, padding + plotHeight)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(0, 212, 255, 0.8)'
    ctx.lineWidth = 2
    ctx.beginPath()

    for (let i = 0; i < profileData.length; i++) {
      const x = padding + (i / (profileData.length - 1)) * plotWidth
      const y = padding + plotHeight - (profileData[i].flipAngle / this.flipAngle) * plotHeight

      if (i === 0) {
        ctx.moveTo(x, y)
      } else {
        ctx.lineTo(x, y)
      }
    }
    ctx.stroke()

    ctx.strokeStyle = 'rgba(56, 239, 125, 0.6)'
    ctx.setLineDash([5, 5])
    ctx.beginPath()

    for (let i = 0; i < profileData.length; i++) {
      const x = padding + (i / (profileData.length - 1)) * plotWidth
      const y = padding + plotHeight - profileData[i].signal * plotHeight

      if (i === 0) {
        ctx.moveTo(x, y)
      } else {
        ctx.lineTo(x, y)
      }
    }
    ctx.stroke()
    ctx.setLineDash([])

    ctx.fillStyle = '#00d4ff'
    ctx.font = '10px Arial'
    ctx.fillText('FA', canvas.width - 40, padding + 15)
    ctx.fillStyle = '#38ef7d'
    ctx.fillText('Signal', canvas.width - 50, padding + 30)
  }

  drawLongitudinalMagnetization () {
    const ctx = this.ctx.longitudinal
    const canvas = this.canvases.longitudinal
    const tissue = TISSUE_TYPES[this.currentTissue]

    ctx.clearRect(0, 0, canvas.width, canvas.height)

    const padding = 40
    const plotWidth = canvas.width - padding * 2
    const plotHeight = canvas.height - padding * 2

    ctx.strokeStyle = 'rgba(255,255,255,0.1)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(padding, padding)
    ctx.lineTo(padding, padding + plotHeight)
    ctx.lineTo(padding + plotWidth, padding + plotHeight)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(255,255,255,0.05)'
    for (let i = 0; i <= 4; i++) {
      const y = padding + (i / 4) * plotHeight
      ctx.beginPath()
      ctx.moveTo(padding, y)
      ctx.lineTo(padding + plotWidth, y)
      ctx.stroke()
    }

    const timeScale = Math.max(this.TR, this.animationTime + 100)
    const points = []
    for (let t = 0; t <= timeScale; t += 10) {
      const E1 = Math.exp(-t / tissue.T1)
      let Mz
      if (this.sequenceType === 'SE') {
        Mz = tissue.M0 * (1 - E1) * (t > 0 ? 1 : 0)
      } else {
        const alpha = this.flipAngle * Math.PI / 180
        Mz = tissue.M0 * Math.cos(alpha) * E1 + tissue.M0 * (1 - E1)
      }
      points.push({ t, Mz })
    }

    ctx.strokeStyle = '#00d4ff'
    ctx.lineWidth = 2
    ctx.beginPath()

    for (let i = 0; i < points.length; i++) {
      const x = padding + (points[i].t / timeScale) * plotWidth
      const y = padding + plotHeight - (points[i].Mz / tissue.M0) * plotHeight

      if (i === 0) {
        ctx.moveTo(x, y)
      } else {
        ctx.lineTo(x, y)
      }
    }
    ctx.stroke()

    ctx.fillStyle = '#fff'
    ctx.font = '12px Arial'
    ctx.fillText(`T1 = ${tissue.T1} ms`, padding + 10, padding + 20)
    ctx.fillText('Mz', padding - 25, padding + 10)
    ctx.fillText('t (ms)', padding + plotWidth - 30, padding + plotHeight + 20)
  }

  drawTransverseMagnetization () {
    const ctx = this.ctx.transverse
    const canvas = this.canvases.transverse
    const tissue = TISSUE_TYPES[this.currentTissue]
    const t2StarModel = this.simulator.t2StarModel
    const T2star = t2StarModel.calculateT2star()

    ctx.clearRect(0, 0, canvas.width, canvas.height)

    const padding = 40
    const plotWidth = canvas.width - padding * 2
    const plotHeight = canvas.height - padding * 2

    ctx.strokeStyle = 'rgba(255,255,255,0.1)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(padding, padding)
    ctx.lineTo(padding, padding + plotHeight)
    ctx.lineTo(padding + plotWidth, padding + plotHeight)
    ctx.stroke()

    const timeScale = Math.max(this.TE * 3, 500)
    const points = []
    for (let t = 0; t <= timeScale; t += 5) {
      const Mxy_T2 = Math.exp(-t / tissue.T2)
      const Mxy_T2star = Math.exp(-t / T2star)
      points.push({ t, Mxy_T2, Mxy_T2star })
    }

    ctx.strokeStyle = '#ff6b6b'
    ctx.lineWidth = 2
    ctx.beginPath()
    for (let i = 0; i < points.length; i++) {
      const x = padding + (points[i].t / timeScale) * plotWidth
      const y = padding + plotHeight - points[i].Mxy_T2 * plotHeight
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()

    ctx.strokeStyle = '#9b59b6'
    ctx.setLineDash([5, 5])
    ctx.beginPath()
    for (let i = 0; i < points.length; i++) {
      const x = padding + (points[i].t / timeScale) * plotWidth
      const y = padding + plotHeight - points[i].Mxy_T2star * plotHeight
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
    ctx.setLineDash([])

    const echoX = padding + (this.TE / timeScale) * plotWidth
    ctx.strokeStyle = 'rgba(56, 239, 125, 0.5)'
    ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.moveTo(echoX, padding)
    ctx.lineTo(echoX, padding + plotHeight)
    ctx.stroke()
    ctx.setLineDash([])

    ctx.fillStyle = '#ff6b6b'
    ctx.font = '11px Arial'
    ctx.fillText(`T2 = ${tissue.T2} ms`, padding + 10, padding + 15)
    ctx.fillStyle = '#9b59b6'
    ctx.fillText(`T2* = ${T2star.toFixed(0)} ms`, padding + 10, padding + 30)
    ctx.fillStyle = '#38ef7d'
    ctx.fillText(`TE = ${this.TE} ms`, echoX + 5, padding + 15)
  }

  drawSignalExport () {
    const ctx = this.ctx.signalExport
    const canvas = this.canvases.signalExport
    const tissue = TISSUE_TYPES[this.currentTissue]

    ctx.clearRect(0, 0, canvas.width, canvas.height)

    const padding = 50
    const plotWidth = canvas.width - padding * 2
    const plotHeight = canvas.height - padding * 2

    ctx.strokeStyle = 'rgba(255,255,255,0.15)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(padding, padding)
    ctx.lineTo(padding, padding + plotHeight)
    ctx.lineTo(padding + plotWidth, padding + plotHeight)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(255,255,255,0.05)'
    for (let i = 0; i <= 5; i++) {
      const y = padding + (i / 5) * plotHeight
      ctx.beginPath()
      ctx.moveTo(padding, y)
      ctx.lineTo(padding + plotWidth, y)
      ctx.stroke()
      ctx.fillStyle = '#666'
      ctx.font = '10px Arial'
      ctx.fillText(`${100 - i * 20}%`, padding - 35, y + 4)
    }

    let dataPoints
    if (this.exportMode === 'TE') {
      const teValues = Array.from({ length: 50 }, (_, i) => 10 + i * 10)
      dataPoints = this.simulator.exportSignalToTE(teValues, this.TR, this.flipAngle, this.sequenceType)
    } else {
      const trValues = Array.from({ length: 50 }, (_, i) => 200 + i * 50)
      dataPoints = this.simulator.exportSignalToTR(trValues, this.TE, this.flipAngle, this.sequenceType)
    }

    ctx.strokeStyle = '#00d4ff'
    ctx.lineWidth = 3
    ctx.beginPath()

    for (let i = 0; i < dataPoints.length; i++) {
      const paramValue = this.exportMode === 'TE' ? dataPoints[i].TE : dataPoints[i].TR
      const maxParam = this.exportMode === 'TE' ? 500 : 2700
      const x = padding + (paramValue / maxParam) * plotWidth
      const y = padding + plotHeight - dataPoints[i].signal * plotHeight

      if (i === 0) {
        ctx.moveTo(x, y)
      } else {
        ctx.lineTo(x, y)
      }
    }
    ctx.stroke()

    ctx.fillStyle = 'rgba(0, 212, 255, 0.1)'
    ctx.lineTo(padding + plotWidth, padding + plotHeight)
    ctx.lineTo(padding, padding + plotHeight)
    ctx.closePath()
    ctx.fill()

    const currentParam = this.exportMode === 'TE' ? this.TE : this.TR
    const maxParam = this.exportMode === 'TE' ? 500 : 2700
    const currentResult = this.simulator.calculateSignalIntensities(this.TR, this.TE, this.flipAngle, this.sequenceType)
    const currentX = padding + (currentParam / maxParam) * plotWidth
    const currentY = padding + plotHeight - currentResult.signal * plotHeight

    ctx.beginPath()
    ctx.arc(currentX, currentY, 8, 0, Math.PI * 2)
    ctx.fillStyle = '#38ef7d'
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.fillStyle = '#38ef7d'
    ctx.font = 'bold 12px Arial'
    ctx.fillText(`当前: ${(currentResult.signal * 100).toFixed(1)}%`, currentX + 10, currentY - 10)

    ctx.fillStyle = '#888'
    ctx.font = '12px Arial'
    ctx.fillText(this.exportMode === 'TE' ? 'TE (ms)' : 'TR (ms)', padding + plotWidth - 50, padding + plotHeight + 30)
    ctx.fillText('信号强度', padding - 40, padding - 10)
  }

  play () {
    this.isPlaying = true
    document.getElementById('btn-play').disabled = true
    document.getElementById('btn-pause').disabled = false
    this.animate()
  }

  pause () {
    this.isPlaying = false
    document.getElementById('btn-play').disabled = false
    document.getElementById('btn-pause').disabled = true
    if (this.animationFrame) {
      cancelAnimationFrame(this.animationFrame)
    }
  }

  reset () {
    this.pause()
    this.animationTime = 0
    this.simulator.blochSolver.reset()
    this.drawAll()
  }

  animate () {
    if (!this.isPlaying) return

    this.animationTime += 10

    if (this.animationTime > this.TR) {
      this.animationTime = 0
      this.simulator.blochSolver.reset()
    }

    this.simulator.blochSolver.relax(10)

    this.drawLongitudinalMagnetization()
    this.drawTransverseMagnetization()

    this.animationFrame = requestAnimationFrame(() => this.animate())
  }

  async exportTECurve () {
    const teValues = Array.from({ length: 20 }, (_, i) => 10 + i * 20)
    const results = this.simulator.exportSignalToTE(teValues, this.TR, this.flipAngle, this.sequenceType)

    const csv = 'TE,Signal,Signal_T1,Signal_T2,T2star\n' +
      results.map(r => `${r.TE},${r.signal},${r.signal_T1},${r.signal_T2 || ''},${r.T2star}`).join('\n')

    this.downloadFile(csv, `TE_curve_${this.currentTissue}_${Date.now()}.csv`, 'text/csv')
  }

  async exportTRCurve () {
    const trValues = Array.from({ length: 20 }, (_, i) => 200 + i * 100)
    const results = this.simulator.exportSignalToTR(trValues, this.TE, this.flipAngle, this.sequenceType)

    const csv = 'TR,Signal,Signal_T1,Signal_T2,T2star\n' +
      results.map(r => `${r.TR},${r.signal},${r.signal_T1},${r.signal_T2 || ''},${r.T2star}`).join('\n')

    this.downloadFile(csv, `TR_curve_${this.currentTissue}_${Date.now()}.csv`, 'text/csv')
  }

  downloadFile (content, filename, type) {
    const blob = new Blob([content], { type })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  async fitT1 () {
    this.showFittingStatus('正在拟合 T1 曲线...')
    try {
      const response = await fetch('/api/fit/t1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tissueType: this.currentTissue,
          TR: this.TR,
          TE: this.TE,
          sequenceType: this.sequenceType
        })
      })
      const result = await response.json()
      this.showFittingResult('T1', result)
    } catch (error) {
      this.showFittingError(error.message)
    }
  }

  async fitT2 () {
    this.showFittingStatus('正在拟合 T2 曲线...')
    try {
      const response = await fetch('/api/fit/t2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tissueType: this.currentTissue,
          TR: this.TR,
          TE: this.TE,
          sequenceType: this.sequenceType
        })
      })
      const result = await response.json()
      this.showFittingResult('T2', result)
    } catch (error) {
      this.showFittingError(error.message)
    }
  }

  async fitT2star () {
    this.showFittingStatus('正在拟合 T2* 曲线...')
    try {
      const response = await fetch('/api/fit/t2star', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tissueType: this.currentTissue,
          TR: this.TR,
          TE: this.TE,
          dB0_ppm: this.dB0_ppm,
          sequenceType: this.sequenceType
        })
      })
      const result = await response.json()
      this.showFittingResult('T2*', result)
    } catch (error) {
      this.showFittingError(error.message)
    }
  }

  showFittingStatus (message) {
    const resultDiv = document.getElementById('fitting-result')
    const outputDiv = document.getElementById('fitting-output')
    resultDiv.classList.remove('hidden')
    outputDiv.innerHTML = `<p>⏳ ${message}</p>`
  }

  showFittingResult (type, result) {
    const resultDiv = document.getElementById('fitting-result')
    const outputDiv = document.getElementById('fitting-output')
    resultDiv.classList.remove('hidden')

    if (result.cached) {
      outputDiv.innerHTML = `
        <p><strong>${type} 拟合结果</strong> (缓存命中)</p>
        <p>${type} = ${result.fittedValue.toFixed(1)} ms</p>
        <p class="r-squared">R² = ${result.rSquared.toFixed(4)}</p>
        <p>迭代次数: ${result.iterations}</p>
      `
    } else {
      outputDiv.innerHTML = `
        <p><strong>${type} 拟合结果</strong></p>
        <p>${type} = ${result.fittedValue.toFixed(1)} ms</p>
        <p class="r-squared">R² = ${result.rSquared.toFixed(4)}</p>
        <p>迭代次数: ${result.iterations}</p>
        <p>计算耗时: ${result.computeTime} ms</p>
      `
    }
  }

  showFittingError (message) {
    const resultDiv = document.getElementById('fitting-result')
    const outputDiv = document.getElementById('fitting-output')
    resultDiv.classList.remove('hidden')
    outputDiv.innerHTML = `<p style="color: #ff6b6b;">❌ 错误: ${message}</p>`
  }

  async saveSnapshot () {
    const result = this.simulator.calculateSignalIntensities(this.TR, this.TE, this.flipAngle, this.sequenceType)

    try {
      const response = await fetch('/api/sequence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tr: this.TR,
          te: this.TE,
          flip_angle: this.flipAngle,
          sequence_type: this.sequenceType,
          b0_inhomogeneity: this.dB0_ppm,
          tissue_type: this.currentTissue,
          signal_intensity: result.signal,
          t1_value: result.T1,
          t2_value: result.T2,
          t2star_value: result.T2star
        })
      })

      if (response.ok) {
        document.getElementById('save-status').textContent = '✓ 快照已保存'
        setTimeout(() => {
          document.getElementById('save-status').textContent = ''
        }, 3000)
      }
    } catch (error) {
      document.getElementById('save-status').textContent = '✗ 保存失败: ' + error.message
      document.getElementById('save-status').style.color = '#ff6b6b'
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new MRIApp()
})
