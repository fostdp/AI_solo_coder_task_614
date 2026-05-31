const tissueTypes = {
    csf: { name: '脑脊液', t1: 2500, t2: 250, color: '#60a5fa' },
    gray: { name: '灰质', t1: 900, t2: 100, color: '#a78bfa' },
    white: { name: '白质', t1: 600, t2: 80, color: '#f0abfc' },
    fat: { name: '脂肪', t1: 250, t2: 60, color: '#fcd34d' },
    tumor: { name: '肿瘤', t1: 1200, t2: 150, color: '#f87171' }
};

const state = {
    tr: 2000,
    te: 100,
    flipAngle: 90,
    b0Inhomogeneity: 0.1,
    speed: 1.0,
    currentTissue: 'gray',
    sequenceType: 'SE',
    isRunning: false,
    animationId: null,
    currentTime: 0,
    cycleCount: 0,
    sequenceId: null,
    snapshots: [],
    magnetization: {
        Mz: 1.0,
        Mxy: 0.0,
        MzHistory: [],
        MxyHistory: []
    },
    exportMode: 'TE'
};

const simulator = new SequenceSimulator({
    TR: state.tr,
    TE: state.te,
    T1: tissueTypes[state.currentTissue].t1,
    T2: tissueTypes[state.currentTissue].t2,
    sequenceType: state.sequenceType,
    flipAngle: state.flipAngle
});

const elements = {
    trSlider: document.getElementById('tr'),
    trValue: document.getElementById('tr-value'),
    teSlider: document.getElementById('te'),
    teValue: document.getElementById('te-value'),
    flipAngleSlider: document.getElementById('flip-angle'),
    flipValue: document.getElementById('flip-value'),
    b0Slider: document.getElementById('b0-inhom'),
    b0Value: document.getElementById('b0-value'),
    speedSlider: document.getElementById('speed'),
    speedValue: document.getElementById('speed-value'),
    t1Value: document.getElementById('t1-value'),
    t2Value: document.getElementById('t2-value'),
    t2starValue: document.getElementById('t2star-value'),
    t1Signal: document.getElementById('t1-signal'),
    t2Signal: document.getElementById('t2-signal'),
    t2starSignal: document.getElementById('t2star-signal'),
    t1Bar: document.getElementById('t1-bar'),
    t2Bar: document.getElementById('t2-bar'),
    t2starBar: document.getElementById('t2star-bar'),
    startBtn: document.getElementById('start-btn'),
    pauseBtn: document.getElementById('pause-btn'),
    resetBtn: document.getElementById('reset-btn'),
    saveBtn: document.getElementById('save-btn'),
    loadBtn: document.getElementById('load-btn'),
    clearBtn: document.getElementById('clear-btn'),
    exportTeBtn: document.getElementById('export-te-btn'),
    exportTrBtn: document.getElementById('export-tr-btn'),
    statusMessage: document.getElementById('status-message'),
    tissueCanvas: document.getElementById('tissue-canvas'),
    pulseCanvas: document.getElementById('pulse-canvas'),
    sliceProfileCanvas: document.getElementById('slice-profile-canvas'),
    longitudinalCanvas: document.getElementById('longitudinal-canvas'),
    transverseCanvas: document.getElementById('transverse-canvas'),
    signalExportCanvas: document.getElementById('signal-export-canvas'),
    historyPanel: document.getElementById('history-panel'),
    historyList: document.getElementById('history-list')
};

const ctx = {
    tissue: elements.tissueCanvas.getContext('2d'),
    pulse: elements.pulseCanvas.getContext('2d'),
    sliceProfile: elements.sliceProfileCanvas.getContext('2d'),
    longitudinal: elements.longitudinalCanvas.getContext('2d'),
    transverse: elements.transverseCanvas.getContext('2d'),
    signalExport: elements.signalExportCanvas.getContext('2d')
};

function updateSimulatorParams() {
    simulator.setTR(state.tr);
    simulator.setTE(state.te);
    simulator.setTissueParams({
        T1: tissueTypes[state.currentTissue].t1,
        T2: tissueTypes[state.currentTissue].t2
    });
    simulator.setSequenceType(state.sequenceType);
    simulator.flipAngle = state.flipAngle;
    simulator.t2starModel.dB0_ppm = state.b0Inhomogeneity;
}

function updateSignalDisplay() {
    updateSimulatorParams();
    const intensities = simulator.calculateSignalIntensities();
    
    elements.t1Signal.textContent = intensities.T1.toFixed(4);
    elements.t2Signal.textContent = intensities.T2.toFixed(4);
    elements.t2starSignal.textContent = intensities.T2star.toFixed(4);
    
    elements.t1Bar.style.width = `${Math.min(intensities.T1 * 100, 100)}%`;
    elements.t2Bar.style.width = `${Math.min(intensities.T2 * 100, 100)}%`;
    elements.t2starBar.style.width = `${Math.min(intensities.T2star * 100, 100)}%`;
    
    const tissue = tissueTypes[state.currentTissue];
    elements.t1Value.textContent = tissue.t1;
    elements.t2Value.textContent = tissue.t2;
    elements.t2starValue.textContent = simulator.t2starModel.calculateT2star().toFixed(1);
}

function drawTissueSample() {
    const canvas = elements.tissueCanvas;
    const c = ctx.tissue;
    const width = canvas.width;
    const height = canvas.height;
    
    c.clearRect(0, 0, width, height);
    
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = Math.min(width, height) * 0.35;
    
    const gradient = c.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius);
    const tissueColor = tissueTypes[state.currentTissue].color;
    gradient.addColorStop(0, tissueColor + 'ff');
    gradient.addColorStop(0.7, tissueColor + 'aa');
    gradient.addColorStop(1, tissueColor + '33');
    
    c.beginPath();
    c.arc(centerX, centerY, radius, 0, Math.PI * 2);
    c.fillStyle = gradient;
    c.fill();
    
    c.strokeStyle = '#00d4ff';
    c.lineWidth = 3;
    c.shadowColor = '#00d4ff';
    c.shadowBlur = 20;
    c.stroke();
    c.shadowBlur = 0;
    
    c.fillStyle = '#ffffff';
    c.font = 'bold 16px Segoe UI';
    c.textAlign = 'center';
    c.fillText(tissueTypes[state.currentTissue].name, centerX, centerY - 30);
    
    const tissue = tissueTypes[state.currentTissue];
    c.font = '12px Segoe UI';
    c.fillStyle = '#00d4ff';
    c.fillText(`T1: ${tissue.t1}ms`, centerX, centerY - 5);
    c.fillStyle = '#10b981';
    c.fillText(`T2: ${tissue.t2}ms`, centerX, centerY + 15);
    c.fillStyle = '#8b5cf6';
    c.fillText(`T2*: ${simulator.t2starModel.calculateT2star().toFixed(1)}ms`, centerX, centerY + 35);
    
    c.font = '11px Segoe UI';
    c.fillStyle = '#f59e0b';
    c.fillText(`序列: ${state.sequenceType === 'SE' ? '自旋回波' : '梯度回波'}`, centerX, centerY + 55);
    
    const pulseIntensity = state.isRunning ? Math.abs(Math.sin(state.currentTime * 0.01 * state.speed)) : 0;
    if (pulseIntensity > 0) {
        c.beginPath();
        c.arc(centerX, centerY, radius + 20, 0, Math.PI * 2 * pulseIntensity);
        c.strokeStyle = `rgba(0, 212, 255, ${pulseIntensity})`;
        c.lineWidth = 3;
        c.stroke();
    }
}

function drawPulseSequence() {
    const canvas = elements.pulseCanvas;
    const c = ctx.pulse;
    const width = canvas.width;
    const height = canvas.height;
    
    c.clearRect(0, 0, width, height);
    
    c.strokeStyle = '#333';
    c.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
        const x = (width / 10) * i;
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, height);
        c.stroke();
    }
    
    for (let i = 0; i <= 4; i++) {
        const y = (height / 4) * i;
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(width, y);
        c.stroke();
    }
    
    c.strokeStyle = '#555';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(50, height * 0.25);
    c.lineTo(width - 20, height * 0.25);
    c.stroke();
    
    c.beginPath();
    c.moveTo(50, height * 0.75);
    c.lineTo(width - 20, height * 0.75);
    c.stroke();
    
    const tr = state.tr;
    const te = state.te;
    const maxTime = tr * 2;
    const currentCycleTime = state.currentTime % tr;
    
    const timeToX = (t) => 50 + ((t % maxTime) / maxTime) * (width - 70);
    
    for (let n = 0; n < 3; n++) {
        const pulseStartTime = n * tr;
        const pulseX = timeToX(pulseStartTime);
        
        const faDisplay = state.flipAngle;
        const pulseHeight = (faDisplay / 180) * height * 0.15;
        
        c.fillStyle = '#f59e0b';
        c.shadowColor = '#f59e0b';
        c.shadowBlur = 10;
        c.fillRect(pulseX - 8, height * 0.25 - pulseHeight, 16, pulseHeight * 2);
        c.shadowBlur = 0;
        
        c.fillStyle = '#ffffff';
        c.font = '10px Segoe UI';
        c.textAlign = 'center';
        c.fillText(`${faDisplay}°`, pulseX, height * 0.08);
        
        if (state.sequenceType === 'SE') {
            const teX = timeToX(pulseStartTime + te / 2);
            
            c.fillStyle = '#10b981';
            c.shadowColor = '#10b981';
            c.shadowBlur = 10;
            c.fillRect(teX - 5, height * 0.25 - pulseHeight * 1.5, 10, pulseHeight * 3);
            c.shadowBlur = 0;
            
            c.fillStyle = '#ffffff';
            c.fillText('180°', teX, height * 0.08);
        }
        
        const echoX = timeToX(pulseStartTime + te);
        const echoHeight = 40 * simulator.calculateSignalIntensities().T2;
        
        c.beginPath();
        c.moveTo(echoX - 30, height * 0.75);
        c.quadraticCurveTo(echoX - 15, height * 0.75 - echoHeight * 0.5, echoX, height * 0.75 - echoHeight);
        c.quadraticCurveTo(echoX + 15, height * 0.75 - echoHeight * 0.5, echoX + 30, height * 0.75);
        c.strokeStyle = '#00d4ff';
        c.lineWidth = 2;
        c.shadowColor = '#00d4ff';
        c.shadowBlur = 10;
        c.stroke();
        c.shadowBlur = 0;
        
        c.fillStyle = '#00d4ff';
        c.fillText('回波', echoX, height * 0.75 - echoHeight - 10);
    }
    
    const currentX = timeToX(state.currentTime);
    c.beginPath();
    c.moveTo(currentX, 0);
    c.lineTo(currentX, height);
    c.strokeStyle = '#ef4444';
    c.lineWidth = 2;
    c.shadowColor = '#ef4444';
    c.shadowBlur = 10;
    c.stroke();
    c.shadowBlur = 0;
    
    c.fillStyle = '#ef4444';
    c.font = 'bold 12px Segoe UI';
    c.fillText(`t=${state.currentTime.toFixed(0)}ms`, currentX + 5, 20);
    
    c.fillStyle = '#888';
    c.font = '11px Segoe UI';
    c.textAlign = 'left';
    c.fillText(`TR: ${state.tr}ms`, 10, height - 35);
    c.fillText(`TE: ${state.te}ms`, 10, height - 20);
    c.fillText(`α: ${state.flipAngle}°`, 10, height - 5);
    c.fillText(`周期: ${state.cycleCount}`, width - 100, height - 20);
    c.textAlign = 'right';
    c.fillText(`序列: ${state.sequenceType === 'SE' ? '自旋回波' : '梯度回波'}`, width - 10, height - 5);
}

function drawSliceProfile() {
    const canvas = elements.sliceProfileCanvas;
    const c = ctx.sliceProfile;
    const width = canvas.width;
    const height = canvas.height;
    const padding = 50;
    
    c.clearRect(0, 0, width, height);
    
    const profile = simulator.sliceProfile.getFlipAngleProfile();
    const intensities = simulator.getSliceProfileIntensities(profile);
    
    c.strokeStyle = '#333';
    c.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
        const y = padding + ((height - 2 * padding) / 5) * i;
        c.beginPath();
        c.moveTo(padding, y);
        c.lineTo(width - padding, y);
        c.stroke();
    }
    
    for (let i = 0; i <= 8; i++) {
        const x = padding + ((width - 2 * padding) / 8) * i;
        c.beginPath();
        c.moveTo(x, padding);
        c.lineTo(x, height - padding);
        c.stroke();
    }
    
    c.strokeStyle = '#888';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(padding, height - padding);
    c.lineTo(width - padding, height - padding);
    c.stroke();
    
    c.beginPath();
    c.moveTo(padding, padding);
    c.lineTo(padding, height - padding);
    c.stroke();
    
    c.fillStyle = '#888';
    c.font = '12px Segoe UI';
    c.textAlign = 'right';
    for (let i = 0; i <= 5; i++) {
        const y = padding + ((height - 2 * padding) / 5) * i;
        const value = 100 - (i / 5) * 100;
        c.fillText(value.toFixed(0) + '%', padding - 10, y + 4);
    }
    
    c.textAlign = 'center';
    for (let i = 0; i <= 4; i++) {
        const x = padding + ((width - 2 * padding) / 4) * i;
        const value = -2 + i;
        c.fillText(value.toFixed(1) + 'z₀', x, height - padding + 20);
    }
    
    c.save();
    c.translate(15, height / 2);
    c.rotate(-Math.PI / 2);
    c.textAlign = 'center';
    c.fillStyle = '#f59e0b';
    c.fillText('翻转角 / 信号强度', 0, 0);
    c.restore();
    
    const zMin = Math.min(...profile.map(p => p.normalized));
    const zMax = Math.max(...profile.map(p => p.normalized));
    
    c.beginPath();
    for (let i = 0; i < profile.length; i++) {
        const p = profile[i];
        const x = padding + ((p.normalized - zMin) / (zMax - zMin)) * (width - 2 * padding);
        const y = padding + (1 - p.flipAngle / 100) * (height - 2 * padding);
        
        if (i === 0) {
            c.moveTo(x, y);
        } else {
            c.lineTo(x, y);
        }
    }
    c.strokeStyle = '#f59e0b';
    c.lineWidth = 3;
    c.shadowColor = '#f59e0b';
    c.shadowBlur = 10;
    c.stroke();
    c.shadowBlur = 0;
    
    c.beginPath();
    for (let i = 0; i < intensities.length; i++) {
        const p = intensities[i];
        const x = padding + ((p.normalized - zMin) / (zMax - zMin)) * (width - 2 * padding);
        const y = padding + (1 - p.T1 / 1) * (height - 2 * padding);
        
        if (i === 0) {
            c.moveTo(x, y);
        } else {
            c.lineTo(x, y);
        }
    }
    c.strokeStyle = '#06b6d4';
    c.lineWidth = 2;
    c.shadowColor = '#06b6d4';
    c.shadowBlur = 8;
    c.stroke();
    c.shadowBlur = 0;
    
    c.font = '11px Segoe UI';
    c.textAlign = 'left';
    c.fillStyle = '#f59e0b';
    c.fillText('— 翻转角轮廓', padding + 10, padding + 15);
    c.fillStyle = '#06b6d4';
    c.fillText('— T1加权信号', padding + 10, padding + 32);
    
    const uniformity = simulator.sliceProfile.calculateUniformity(profile);
    c.fillStyle = '#ffffff';
    c.fillText(`均匀性: ${uniformity.uniformity.toFixed(1)}%`, padding + 10, padding + 52);
    c.fillText(`层厚: ${(simulator.sliceProfile.sliceThickness * 1000).toFixed(1)}mm`, padding + 10, padding + 68);
}

function drawLongitudinalMagnetization() {
    const canvas = elements.longitudinalCanvas;
    const c = ctx.longitudinal;
    const width = canvas.width;
    const height = canvas.height;
    const padding = 50;
    
    c.clearRect(0, 0, width, height);
    
    c.strokeStyle = '#333';
    c.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
        const y = padding + ((height - 2 * padding) / 5) * i;
        c.beginPath();
        c.moveTo(padding, y);
        c.lineTo(width - padding, y);
        c.stroke();
    }
    
    for (let i = 0; i <= 10; i++) {
        const x = padding + ((width - 2 * padding) / 10) * i;
        c.beginPath();
        c.moveTo(x, padding);
        c.lineTo(x, height - padding);
        c.stroke();
    }
    
    c.strokeStyle = '#888';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(padding, height - padding);
    c.lineTo(width - padding, height - padding);
    c.stroke();
    
    c.beginPath();
    c.moveTo(padding, padding);
    c.lineTo(padding, height - padding);
    c.stroke();
    
    c.fillStyle = '#888';
    c.font = '12px Segoe UI';
    c.textAlign = 'right';
    for (let i = 0; i <= 5; i++) {
        const y = padding + ((height - 2 * padding) / 5) * i;
        const value = 1 - (i / 5);
        c.fillText(value.toFixed(1), padding - 10, y + 4);
    }
    
    c.textAlign = 'center';
    const maxDisplayTime = state.tr * 2;
    for (let i = 0; i <= 4; i++) {
        const x = padding + ((width - 2 * padding) / 4) * i;
        const value = (maxDisplayTime / 4) * i;
        c.fillText(value.toFixed(0) + 'ms', x, height - padding + 20);
    }
    
    c.fillStyle = '#00d4ff';
    c.font = 'bold 14px Segoe UI';
    c.fillText('时间 (ms)', width / 2, height - 10);
    
    c.save();
    c.translate(15, height / 2);
    c.rotate(-Math.PI / 2);
    c.textAlign = 'center';
    c.fillStyle = '#f59e0b';
    c.fillText('Mz / M0', 0, 0);
    c.restore();
    
    const history = state.magnetization.MzHistory;
    
    if (history.length > 1) {
        c.beginPath();
        for (let i = 0; i < history.length; i++) {
            const point = history[i];
            const x = padding + ((point.t % maxDisplayTime) / maxDisplayTime) * (width - 2 * padding);
            const y = padding + (1 - point.value) * (height - 2 * padding);
            
            if (i === 0) {
                c.moveTo(x, y);
            } else {
                c.lineTo(x, y);
            }
        }
        c.strokeStyle = '#f59e0b';
        c.lineWidth = 3;
        c.shadowColor = '#f59e0b';
        c.shadowBlur = 10;
        c.stroke();
        c.shadowBlur = 0;
    }
    
    const currentMag = simulator.blochSolver.getLongitudinal();
    const currentX = padding + ((state.currentTime % maxDisplayTime) / maxDisplayTime) * (width - 2 * padding);
    const currentY = padding + (1 - currentMag) * (height - 2 * padding);
    
    c.beginPath();
    c.arc(currentX, currentY, 8, 0, Math.PI * 2);
    c.fillStyle = '#f59e0b';
    c.shadowColor = '#f59e0b';
    c.shadowBlur = 20;
    c.fill();
    c.shadowBlur = 0;
    
    c.fillStyle = '#ffffff';
    c.font = 'bold 12px Segoe UI';
    c.textAlign = 'left';
    c.fillText(`Mz = ${currentMag.toFixed(4)}`, padding + 10, padding + 20);
}

function drawTransverseMagnetization() {
    const canvas = elements.transverseCanvas;
    const c = ctx.transverse;
    const width = canvas.width;
    const height = canvas.height;
    const padding = 50;
    
    c.clearRect(0, 0, width, height);
    
    c.strokeStyle = '#333';
    c.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
        const y = padding + ((height - 2 * padding) / 5) * i;
        c.beginPath();
        c.moveTo(padding, y);
        c.lineTo(width - padding, y);
        c.stroke();
    }
    
    for (let i = 0; i <= 10; i++) {
        const x = padding + ((width - 2 * padding) / 10) * i;
        c.beginPath();
        c.moveTo(x, padding);
        c.lineTo(x, height - padding);
        c.stroke();
    }
    
    c.strokeStyle = '#888';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(padding, height - padding);
    c.lineTo(width - padding, height - padding);
    c.stroke();
    
    c.beginPath();
    c.moveTo(padding, padding);
    c.lineTo(padding, height - padding);
    c.stroke();
    
    c.fillStyle = '#888';
    c.font = '12px Segoe UI';
    c.textAlign = 'right';
    for (let i = 0; i <= 5; i++) {
        const y = padding + ((height - 2 * padding) / 5) * i;
        const value = 1 - (i / 5);
        c.fillText(value.toFixed(1), padding - 10, y + 4);
    }
    
    c.textAlign = 'center';
    const maxDisplayTime = state.tr * 2;
    for (let i = 0; i <= 4; i++) {
        const x = padding + ((width - 2 * padding) / 4) * i;
        const value = (maxDisplayTime / 4) * i;
        c.fillText(value.toFixed(0) + 'ms', x, height - padding + 20);
    }
    
    c.fillStyle = '#00d4ff';
    c.font = 'bold 14px Segoe UI';
    c.fillText('时间 (ms)', width / 2, height - 10);
    
    c.save();
    c.translate(15, height / 2);
    c.rotate(-Math.PI / 2);
    c.textAlign = 'center';
    c.fillStyle = '#10b981';
    c.fillText('Mxy / M0', 0, 0);
    c.restore();
    
    const history = state.magnetization.MxyHistory;
    
    if (history.length > 1) {
        c.beginPath();
        for (let i = 0; i < history.length; i++) {
            const point = history[i];
            const x = padding + ((point.t % maxDisplayTime) / maxDisplayTime) * (width - 2 * padding);
            const y = padding + (1 - point.value) * (height - 2 * padding);
            
            if (i === 0) {
                c.moveTo(x, y);
            } else {
                c.lineTo(x, y);
            }
        }
        c.strokeStyle = '#10b981';
        c.lineWidth = 3;
        c.shadowColor = '#10b981';
        c.shadowBlur = 10;
        c.stroke();
        c.shadowBlur = 0;
    }
    
    const currentMag = simulator.blochSolver.getTransverse();
    const currentX = padding + ((state.currentTime % maxDisplayTime) / maxDisplayTime) * (width - 2 * padding);
    const currentY = padding + (1 - currentMag) * (height - 2 * padding);
    
    c.beginPath();
    c.arc(currentX, currentY, 8, 0, Math.PI * 2);
    c.fillStyle = '#10b981';
    c.shadowColor = '#10b981';
    c.shadowBlur = 20;
    c.fill();
    c.shadowBlur = 0;
    
    c.fillStyle = '#ffffff';
    c.font = 'bold 12px Segoe UI';
    c.textAlign = 'left';
    c.fillText(`Mxy = ${currentMag.toFixed(4)}`, padding + 10, padding + 20);
    
    if (state.sequenceType === 'GRE') {
        c.fillStyle = '#8b5cf6';
        c.fillText('(T2*衰减)', padding + 10, padding + 38);
    }
}

function drawSignalExport() {
    const canvas = elements.signalExportCanvas;
    const c = ctx.signalExport;
    const width = canvas.width;
    const height = canvas.height;
    const padding = 50;
    
    c.clearRect(0, 0, width, height);
    
    let data;
    let xLabel, title;
    
    if (state.exportMode === 'TE') {
        const teValues = [];
        for (let te = 10; te <= 200; te += 10) {
            teValues.push(te);
        }
        data = simulator.exportSignalToTE(teValues);
        xLabel = '回波时间 TE (ms)';
        title = '信号强度 vs TE';
    } else {
        const trValues = [];
        for (let tr = 200; tr <= 3000; tr += 200) {
            trValues.push(tr);
        }
        data = simulator.exportSignalToTR(trValues);
        xLabel = '重复时间 TR (ms)';
        title = '信号强度 vs TR';
    }
    
    c.strokeStyle = '#333';
    c.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
        const y = padding + ((height - 2 * padding) / 5) * i;
        c.beginPath();
        c.moveTo(padding, y);
        c.lineTo(width - padding, y);
        c.stroke();
    }
    
    for (let i = 0; i <= 10; i++) {
        const x = padding + ((width - 2 * padding) / 10) * i;
        c.beginPath();
        c.moveTo(x, padding);
        c.lineTo(x, height - padding);
        c.stroke();
    }
    
    c.strokeStyle = '#888';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(padding, height - padding);
    c.lineTo(width - padding, height - padding);
    c.stroke();
    
    c.beginPath();
    c.moveTo(padding, padding);
    c.lineTo(padding, height - padding);
    c.stroke();
    
    c.fillStyle = '#888';
    c.font = '12px Segoe UI';
    c.textAlign = 'right';
    for (let i = 0; i <= 5; i++) {
        const y = padding + ((height - 2 * padding) / 5) * i;
        const value = 1 - (i / 5);
        c.fillText(value.toFixed(1), padding - 10, y + 4);
    }
    
    const xKey = state.exportMode === 'TE' ? 'TE' : 'TR';
    const xMin = Math.min(...data.map(d => d[xKey]));
    const xMax = Math.max(...data.map(d => d[xKey]));
    
    c.textAlign = 'center';
    for (let i = 0; i <= 5; i++) {
        const x = padding + ((width - 2 * padding) / 5) * i;
        const value = xMin + (xMax - xMin) * (i / 5);
        c.fillText(value.toFixed(0), x, height - padding + 20);
    }
    
    c.fillStyle = '#00d4ff';
    c.font = 'bold 14px Segoe UI';
    c.fillText(xLabel, width / 2, height - 10);
    
    c.save();
    c.translate(15, height / 2);
    c.rotate(-Math.PI / 2);
    c.textAlign = 'center';
    c.fillStyle = '#ffffff';
    c.fillText('信号强度', 0, 0);
    c.restore();
    
    const plotCurve = (key, color) => {
        c.beginPath();
        for (let i = 0; i < data.length; i++) {
            const d = data[i];
            const x = padding + ((d[xKey] - xMin) / (xMax - xMin)) * (width - 2 * padding);
            const y = padding + (1 - d[key]) * (height - 2 * padding);
            
            if (i === 0) {
                c.moveTo(x, y);
            } else {
                c.lineTo(x, y);
            }
        }
        c.strokeStyle = color;
        c.lineWidth = 3;
        c.shadowColor = color;
        c.shadowBlur = 10;
        c.stroke();
        c.shadowBlur = 0;
    };
    
    plotCurve('T1', '#f59e0b');
    plotCurve('T2', '#10b981');
    plotCurve('T2star', '#8b5cf6');
    
    c.font = '12px Segoe UI';
    c.textAlign = 'left';
    c.fillStyle = '#f59e0b';
    c.fillText('— T1加权', padding + 10, padding + 15);
    c.fillStyle = '#10b981';
    c.fillText('— T2加权', padding + 10, padding + 32);
    c.fillStyle = '#8b5cf6';
    c.fillText('— T2*加权', padding + 10, padding + 49);
    
    const currentKey = state.exportMode === 'TE' ? state.te : state.tr;
    const currentX = padding + ((currentKey - xMin) / (xMax - xMin)) * (width - 2 * padding);
    c.beginPath();
    c.moveTo(currentX, padding);
    c.lineTo(currentX, height - padding);
    c.strokeStyle = '#ef4444';
    c.lineWidth = 2;
    c.shadowColor = '#ef4444';
    c.shadowBlur = 10;
    c.stroke();
    c.shadowBlur = 0;
    
    c.fillStyle = '#ef4444';
    c.font = 'bold 11px Segoe UI';
    c.fillText(`当前${xKey}: ${currentKey}`, currentX + 5, padding + 15);
    
    c.fillStyle = '#ffffff';
    c.font = 'bold 12px Segoe UI';
    c.textAlign = 'center';
    c.fillText(title, width / 2, padding - 15);
}

function animate() {
    if (!state.isRunning) return;
    
    const dt = 16 * state.speed;
    state.currentTime += dt;
    
    const prevCycle = Math.floor((state.currentTime - dt) / state.tr);
    const currentCycle = Math.floor(state.currentTime / state.tr);
    if (currentCycle > prevCycle) {
        state.cycleCount = currentCycle;
    }
    
    const tInCycle = state.currentTime % state.tr;
    if (tInCycle < dt / 2) {
        simulator.blochSolver.applyPulse(state.flipAngle);
    }
    
    if (state.sequenceType === 'SE' && Math.abs(tInCycle - state.te / 2) < dt / 2) {
        simulator.blochSolver.applyPulse(180);
    }
    
    simulator.blochSolver.relax(dt);
    
    const mz = simulator.blochSolver.getLongitudinal();
    const mxy = simulator.blochSolver.getTransverse();
    
    state.magnetization.Mz = mz;
    state.magnetization.Mxy = mxy;
    
    state.magnetization.MzHistory.push({ t: state.currentTime, value: mz });
    state.magnetization.MxyHistory.push({ t: state.currentTime, value: mxy });
    
    const maxHistory = 1000;
    if (state.magnetization.MzHistory.length > maxHistory) {
        state.magnetization.MzHistory.shift();
        state.magnetization.MxyHistory.shift();
    }
    
    drawTissueSample();
    drawPulseSequence();
    drawSliceProfile();
    drawLongitudinalMagnetization();
    drawTransverseMagnetization();
    drawSignalExport();
    
    state.animationId = requestAnimationFrame(animate);
}

function startAnimation() {
    if (state.isRunning) return;
    state.isRunning = true;
    animate();
    showStatus('动画已开始', 'info');
}

function pauseAnimation() {
    state.isRunning = false;
    if (state.animationId) {
        cancelAnimationFrame(state.animationId);
        state.animationId = null;
    }
    showStatus('动画已暂停', 'info');
}

function resetAnimation() {
    pauseAnimation();
    state.currentTime = 0;
    state.cycleCount = 0;
    state.magnetization.Mz = 1.0;
    state.magnetization.Mxy = 0.0;
    state.magnetization.MzHistory = [];
    state.magnetization.MxyHistory = [];
    
    simulator.blochSolver.reset();
    
    state.magnetization.MzHistory.push({ t: 0, value: 1.0 });
    state.magnetization.MxyHistory.push({ t: 0, value: 0.0 });
    
    drawTissueSample();
    drawPulseSequence();
    drawSliceProfile();
    drawLongitudinalMagnetization();
    drawTransverseMagnetization();
    drawSignalExport();
    showStatus('已重置', 'info');
}

async function saveSnapshot() {
    try {
        if (!state.sequenceId) {
            const seqResponse = await fetch('/api/sequence', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    tr: state.tr, 
                    te: state.te,
                    flip_angle: state.flipAngle,
                    sequence_type: state.sequenceType,
                    b0_inhomogeneity: state.b0Inhomogeneity
                })
            });
            const seqData = await seqResponse.json();
            state.sequenceId = seqData.id;
        }
        
        const tissue = tissueTypes[state.currentTissue];
        const intensities = simulator.calculateSignalIntensities();
        
        const snapshot = {
            sequence_id: state.sequenceId,
            tissue_type: state.currentTissue,
            t1_weighted: intensities.T1,
            t2_weighted: intensities.T2,
            t2star_weighted: intensities.T2star,
            longitudinal_magnetization: state.magnetization.Mz,
            transverse_magnetization: state.magnetization.Mxy,
            t2star_magnetization: state.magnetization.Mxy,
            t1: tissue.t1,
            t2: tissue.t2,
            t2star: intensities.T2starValue,
            flip_angle: state.flipAngle,
            sequence_type: state.sequenceType,
            b0_inhomogeneity: state.b0Inhomogeneity,
            timestamp: state.currentTime
        };
        
        const response = await fetch('/api/snapshot', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(snapshot)
        });
        
        const data = await response.json();
        if (data.success) {
            showStatus(`快照已保存 (ID: ${data.id})`, 'success');
        }
    } catch (error) {
        showStatus('保存失败: ' + error.message, 'error');
    }
}

async function loadHistory() {
    try {
        const response = await fetch('/api/sequences');
        const sequences = await response.json();
        
        if (sequences.length === 0) {
            showStatus('没有历史记录', 'info');
            return;
        }
        
        let html = '';
        for (const seq of sequences) {
            const snapResponse = await fetch(`/api/snapshots/${seq.id}`);
            const snapshots = await snapResponse.json();
            
            html += `
                <div class="history-item">
                    <div class="history-item-header">
                        <span><strong>序列 #${seq.id}</strong></span>
                        <span>${new Date(seq.created_at).toLocaleString()}</span>
                    </div>
                    <div class="history-item-params">
                        <span>TR: ${seq.tr}ms</span>
                        <span>TE: ${seq.te}ms</span>
                        <span>α: ${seq.flip_angle}°</span>
                        <span>${seq.sequence_type}</span>
                        <span>快照: ${snapshots.length}</span>
                    </div>
                    <button class="history-load-btn" onclick="loadSequence(${seq.id}, ${seq.tr}, ${seq.te})">加载此序列</button>
                </div>
            `;
        }
        
        elements.historyList.innerHTML = html;
        elements.historyPanel.style.display = 'block';
        showStatus('历史记录已加载', 'success');
    } catch (error) {
        showStatus('加载失败: ' + error.message, 'error');
    }
}

async function loadSequence(id, tr, te) {
    state.sequenceId = id;
    state.tr = tr;
    state.te = te;
    elements.trSlider.value = tr;
    elements.teSlider.value = te;
    elements.trValue.textContent = tr;
    elements.teValue.textContent = te;
    updateSignalDisplay();
    resetAnimation();
    showStatus(`已加载序列 #${id}`, 'success');
}

async function clearAllData() {
    if (!confirm('确定要清空所有数据吗？此操作不可撤销。')) return;
    
    try {
        const response = await fetch('/api/snapshots', {
            method: 'DELETE'
        });
        const data = await response.json();
        if (data.success) {
            state.sequenceId = null;
            elements.historyPanel.style.display = 'none';
            showStatus('所有数据已清空', 'success');
        }
    } catch (error) {
        showStatus('清空失败: ' + error.message, 'error');
    }
}

function exportTECurve() {
    state.exportMode = 'TE';
    drawSignalExport();
    showStatus('显示TE信号曲线', 'info');
}

function exportTRCurve() {
    state.exportMode = 'TR';
    drawSignalExport();
    showStatus('显示TR信号曲线', 'info');
}

function showStatus(message, type = 'info') {
    elements.statusMessage.textContent = message;
    elements.statusMessage.className = `status-message ${type}`;
    setTimeout(() => {
        elements.statusMessage.className = 'status-message';
    }, 3000);
}

function setupEventListeners() {
    elements.trSlider.addEventListener('input', (e) => {
        state.tr = parseFloat(e.target.value);
        elements.trValue.textContent = state.tr;
        updateSignalDisplay();
        resetAnimation();
    });
    
    elements.teSlider.addEventListener('input', (e) => {
        state.te = parseFloat(e.target.value);
        elements.teValue.textContent = state.te;
        updateSignalDisplay();
        resetAnimation();
    });
    
    elements.flipAngleSlider.addEventListener('input', (e) => {
        state.flipAngle = parseFloat(e.target.value);
        elements.flipValue.textContent = state.flipAngle;
        simulator.flipAngle = state.flipAngle;
        simulator.sliceProfile.targetFlipAngle = state.flipAngle;
        updateSignalDisplay();
        resetAnimation();
    });
    
    elements.b0Slider.addEventListener('input', (e) => {
        state.b0Inhomogeneity = parseFloat(e.target.value);
        elements.b0Value.textContent = state.b0Inhomogeneity;
        simulator.t2starModel.dB0_ppm = state.b0Inhomogeneity;
        updateSignalDisplay();
    });
    
    elements.speedSlider.addEventListener('input', (e) => {
        state.speed = parseFloat(e.target.value);
        elements.speedValue.textContent = state.speed.toFixed(1);
    });
    
    document.querySelectorAll('.seq-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.seq-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.sequenceType = btn.dataset.seq;
            simulator.setSequenceType(state.sequenceType);
            updateSignalDisplay();
            resetAnimation();
        });
    });
    
    document.querySelectorAll('.tissue-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tissue-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.currentTissue = btn.dataset.tissue;
            updateSignalDisplay();
            resetAnimation();
        });
    });
    
    elements.startBtn.addEventListener('click', startAnimation);
    elements.pauseBtn.addEventListener('click', pauseAnimation);
    elements.resetBtn.addEventListener('click', resetAnimation);
    elements.saveBtn.addEventListener('click', saveSnapshot);
    elements.loadBtn.addEventListener('click', loadHistory);
    elements.clearBtn.addEventListener('click', clearAllData);
    elements.exportTeBtn.addEventListener('click', exportTECurve);
    elements.exportTrBtn.addEventListener('click', exportTRCurve);
}

async function init() {
    setupEventListeners();
    
    try {
        const response = await fetch('/api/sequence');
        const data = await response.json();
        if (data.tr && data.te) {
            state.tr = data.tr;
            state.te = data.te;
            elements.trSlider.value = data.tr;
            elements.teSlider.value = data.te;
            elements.trValue.textContent = data.tr;
            elements.teValue.textContent = data.te;
        }
    } catch (e) {
        console.log('使用默认参数');
    }
    
    const tissue = tissueTypes[state.currentTissue];
    elements.t1Value.textContent = tissue.t1;
    elements.t2Value.textContent = tissue.t2;
    
    updateSignalDisplay();
    resetAnimation();
    showStatus('欢迎使用MRI序列模拟框架！点击"开始"按钮开始动画。', 'info');
}

window.loadSequence = loadSequence;
window.addEventListener('DOMContentLoaded', init);
