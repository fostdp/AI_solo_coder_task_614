/**
 * MRI Sequence Simulation Framework
 * 核磁共振成像序列模拟框架
 * 
 * 包含:
 * - Bloch方程数值求解器 (RK4方法)
 * - T2*效应模型 (B0不均匀性、梯度散相)
 * - 层选空间分布 (sinc脉冲翻转角轮廓)
 * - 信号强度沿回波时间数值导出
 */

class BlochSolver {
    constructor(params = {}) {
        this.M0 = params.M0 || 1.0;
        this.T1 = params.T1 || 900;
        this.T2 = params.T2 || 100;
        this.T2star = params.T2star || 50;
        this.gamma = 42.58;
        this.gammaRad = this.gamma * 2 * Math.PI;
        this.dB0 = params.dB0 || 0.02;
        this.gradient = params.gradient || 0;
        this.offResonance = params.offResonance || 0;
        
        this.M = { x: 0, y: 0, z: this.M0 };
    }

    reset() {
        this.M = { x: 0, y: 0, z: this.M0 };
    }

    setState(mx, my, mz) {
        this.M = { x: mx, y: my, z: mz };
    }

    getState() {
        return { ...this.M };
    }

    dMdt(M, t, Bx = 0, By = 0, Bz = 0) {
        const { x, y, z } = M;
        
        const B_total_z = Bz + this.dB0;
        
        const dMx = this.gammaRad * (y * B_total_z - z * By) - x / this.T2star;
        const dMy = this.gammaRad * (z * Bx - x * B_total_z) - y / this.T2star;
        const dMz = this.gammaRad * (x * By - y * Bx) + (this.M0 - z) / this.T1;
        
        return { x: dMx, y: dMy, z: dMz };
    }

    stepRK4(dt, Bx = 0, By = 0, Bz = 0) {
        const k1 = this.dMdt(this.M, 0, Bx, By, Bz);
        
        const M2 = {
            x: this.M.x + k1.x * dt / 2,
            y: this.M.y + k1.y * dt / 2,
            z: this.M.z + k1.z * dt / 2
        };
        const k2 = this.dMdt(M2, dt / 2, Bx, By, Bz);
        
        const M3 = {
            x: this.M.x + k2.x * dt / 2,
            y: this.M.y + k2.y * dt / 2,
            z: this.M.z + k2.z * dt / 2
        };
        const k3 = this.dMdt(M3, dt / 2, Bx, By, Bz);
        
        const M4 = {
            x: this.M.x + k3.x * dt,
            y: this.M.y + k3.y * dt,
            z: this.M.z + k3.z * dt
        };
        const k4 = this.dMdt(M4, dt, Bx, By, Bz);
        
        this.M.x += (k1.x + 2 * k2.x + 2 * k3.x + k4.x) * dt / 6;
        this.M.y += (k1.y + 2 * k2.y + 2 * k3.y + k4.y) * dt / 6;
        this.M.z += (k1.z + 2 * k2.z + 2 * k3.z + k4.z) * dt / 6;
        
        return this.getState();
    }

    applyPulse(flipAngle, phase = 0) {
        const alpha = flipAngle * Math.PI / 180;
        const cosA = Math.cos(alpha);
        const sinA = Math.sin(alpha);
        const cosP = Math.cos(phase);
        const sinP = Math.sin(phase);
        
        const { x, y, z } = this.M;
        
        const Mxy = Math.sqrt(x * x + y * y);
        const phi = Math.atan2(y, x);
        
        const newX = x * cosA + z * sinA * cosP;
        const newY = y * cosA + z * sinA * sinP;
        const newZ = -Mxy * sinA + z * cosA;
        
        this.M = { x: newX, y: newY, z: newZ };
        return this.getState();
    }

    relax(dt) {
        const E1 = Math.exp(-dt / this.T1);
        const E2 = Math.exp(-dt / this.T2star);
        
        this.M.x *= E2;
        this.M.y *= E2;
        this.M.z = this.M0 + (this.M.z - this.M0) * E1;
        
        return this.getState();
    }

    precess(dt, deltaOmega = 0) {
        const phase = deltaOmega * dt;
        const cosP = Math.cos(phase);
        const sinP = Math.sin(phase);
        
        const newX = this.M.x * cosP - this.M.y * sinP;
        const newY = this.M.x * sinP + this.M.y * cosP;
        
        this.M.x = newX;
        this.M.y = newY;
        
        return this.getState();
    }

    getMagnitude() {
        return Math.sqrt(this.M.x ** 2 + this.M.y ** 2 + this.M.z ** 2);
    }

    getTransverse() {
        return Math.sqrt(this.M.x ** 2 + this.M.y ** 2);
    }

    getLongitudinal() {
        return this.M.z;
    }
}

class T2StarModel {
    constructor(params = {}) {
        this.T2 = params.T2 || 100;
        this.dB0_ppm = params.dB0_ppm || 0.1;
        this.B0 = params.B0 || 3.0;
        this.gradientStrength = params.gradientStrength || 0;
        this.voxelSize = params.voxelSize || 0.01;
        this.gamma = 42.58;
        this.gammaRad = this.gamma * 2 * Math.PI;
        this.T2prime = params.T2prime || 60;
    }

    calculateT2star() {
        const deltaNu_Hz = this.gamma * this.B0 * this.dB0_ppm * 1e-6 * 1000;
        const T2star_b0 = deltaNu_Hz > 0 ? 1000 / (Math.PI * 2 * deltaNu_Hz) : Infinity;
        
        const gradientDeformation = this.gradientStrength * this.voxelSize / 2;
        const T2star_gradient = gradientDeformation > 0 ? 
            1000 / (Math.PI * this.gamma * 1000 * gradientDeformation) : Infinity;
        
        const T2star = 1 / (1 / this.T2 + 1 / this.T2prime + 1 / T2star_b0 + 1 / T2star_gradient);
        
        return T2star;
    }

    signalDecay(t, T2star = null) {
        const t2s = T2star || this.calculateT2star();
        return Math.exp(-t / t2s);
    }

    signalDecayFull(t, BzDistribution = null) {
        if (!BzDistribution) {
            return this.signalDecay(t);
        }
        
        let signal = 0;
        const t_s = t / 1000;
        for (const dBz of BzDistribution) {
            const phase = this.gammaRad * dBz * t_s;
            signal += Math.cos(phase) * Math.exp(-t / this.T2);
        }
        return signal / BzDistribution.length;
    }

    generateB0Distribution(nSamples = 100, type = 'gaussian') {
        const distribution = [];
        const sigma = this.dB0_ppm * this.B0 * 1e-6;
        
        for (let i = 0; i < nSamples; i++) {
            const u1 = Math.random();
            const u2 = Math.random();
            const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
            distribution.push(z * sigma);
        }
        
        return distribution;
    }

    getT2ContributionBreakdown() {
        const T2star = this.calculateT2star();
        const deltaNu_Hz = this.gamma * this.B0 * this.dB0_ppm * 1e-6 * 1000;
        const T2star_b0 = deltaNu_Hz > 0 ? 1000 / (Math.PI * 2 * deltaNu_Hz) : Infinity;
        
        return {
            T2: this.T2,
            T2prime: this.T2prime,
            T2star_b0: T2star_b0,
            T2star: T2star,
            contribution_T2: (1 / this.T2) / (1 / T2star),
            contribution_T2prime: (1 / this.T2prime) / (1 / T2star),
            contribution_B0: (1 / T2star_b0) / (1 / T2star)
        };
    }
}

class SliceProfile {
    constructor(params = {}) {
        this.sliceThickness = params.sliceThickness || 0.005;
        this.gradientStrength = params.gradientStrength || 0.01;
        this.pulseType = params.pulseType || 'sinc';
        this.pulseDuration = params.pulseDuration || 0.004;
        this.nLobes = params.nLobes || 3;
        this.apodization = params.apodization || 'hanning';
        this.targetFlipAngle = params.targetFlipAngle || 90;
        
        this.gamma = 42.58e6;
    }

    sincPulse(t, nLobes = 3) {
        const tau = this.pulseDuration;
        const center = tau / 2;
        const x = 2 * Math.PI * nLobes * (t - center) / tau;
        
        if (Math.abs(x) < 1e-10) return 1;
        return Math.sin(x) / x;
    }

    apodize(t, amplitude) {
        const tau = this.pulseDuration;
        
        switch (this.apodization) {
            case 'hanning':
                const hann = 0.5 * (1 - Math.cos(2 * Math.PI * t / tau));
                return amplitude * hann;
            case 'hamming':
                const hamm = 0.54 + 0.46 * Math.cos(2 * Math.PI * t / tau);
                return amplitude * hamm;
            default:
                return amplitude;
        }
    }

    getPulseAmplitude(t) {
        let amplitude = this.sincPulse(t, this.nLobes);
        amplitude = this.apodize(t, amplitude);
        return amplitude;
    }

    calculateFlipAngle(zPosition, pulseAmplitudeScale = 1) {
        const omega = this.gamma * this.gradientStrength * zPosition;
        const tau = this.pulseDuration;
        const dt = tau / 1000;
        
        let integral = 0;
        for (let t = 0; t < tau; t += dt) {
            const B1 = this.getPulseAmplitude(t) * pulseAmplitudeScale;
            const phase = omega * (t - tau / 2);
            integral += B1 * Math.cos(phase) * dt;
        }
        
        return Math.abs(2 * Math.PI * this.gamma * integral * 180 / Math.PI);
    }

    getFlipAngleProfile(zRange = null, nPoints = 101) {
        if (!zRange) {
            zRange = [-this.sliceThickness * 2, this.sliceThickness * 2];
        }
        
        const profile = [];
        const dz = (zRange[1] - zRange[0]) / (nPoints - 1);
        
        const centerFA = this.calculateFlipAngle(0);
        const scale = this.targetFlipAngle / centerFA;
        
        for (let i = 0; i < nPoints; i++) {
            const z = zRange[0] + i * dz;
            const fa = this.calculateFlipAngle(z, scale);
            profile.push({ z, flipAngle: fa, normalized: z / this.sliceThickness });
        }
        
        return profile;
    }

    getSliceThicknessFromProfile(threshold = 0.5) {
        const profile = this.getFlipAngleProfile();
        const maxFA = Math.max(...profile.map(p => p.flipAngle));
        const thresholdFA = maxFA * threshold;
        
        let inside = false;
        let zStart = 0, zEnd = 0;
        
        for (const point of profile) {
            if (point.flipAngle >= thresholdFA && !inside) {
                inside = true;
                zStart = point.z;
            }
            if (point.flipAngle < thresholdFA && inside) {
                zEnd = point.z;
                break;
            }
        }
        
        return zEnd - zStart;
    }

    getPulseTimeDomain(nPoints = 200) {
        const waveform = [];
        const dt = this.pulseDuration / (nPoints - 1);
        
        for (let i = 0; i < nPoints; i++) {
            const t = i * dt;
            waveform.push({ t, amplitude: this.getPulseAmplitude(t) });
        }
        
        return waveform;
    }

    calculateUniformity(profile = null) {
        if (!profile) profile = this.getFlipAngleProfile();
        
        const centerIndex = Math.floor(profile.length / 2);
        const centerFA = profile[centerIndex].flipAngle;
        
        const sliceProfile = profile.filter(p => 
            Math.abs(p.z) <= this.sliceThickness / 2
        );
        
        const FAs = sliceProfile.map(p => p.flipAngle);
        const meanFA = FAs.reduce((a, b) => a + b, 0) / FAs.length;
        const variance = FAs.reduce((a, b) => a + (b - meanFA) ** 2, 0) / FAs.length;
        const stdFA = Math.sqrt(variance);
        
        const minFA = Math.min(...FAs);
        const maxFA = Math.max(...FAs);
        
        return {
            mean: meanFA,
            std: stdFA,
            uniformity: (1 - stdFA / centerFA) * 100,
            min: minFA,
            max: maxFA,
            center: centerFA
        };
    }
}

class SequenceSimulator {
    constructor(params = {}) {
        this.TR = params.TR || 2000;
        this.TE = params.TE || 100;
        this.sequenceType = params.sequenceType || 'SE';
        this.flipAngle = params.flipAngle || 90;
        
        this.tissueParams = {
            T1: params.T1 || 900,
            T2: params.T2 || 100,
            M0: params.M0 || 1.0
        };
        
        this.blochSolver = new BlochSolver(this.tissueParams);
        this.t2starModel = new T2StarModel({
            T2: this.tissueParams.T2,
            dB0: params.dB0 || 0.02
        });
        this.sliceProfile = new SliceProfile({
            targetFlipAngle: this.flipAngle
        });
        
        this.signalHistory = [];
        this.timePoints = [];
    }

    setSequenceType(type) {
        this.sequenceType = type;
    }

    setTR(tr) {
        this.TR = tr;
    }

    setTE(te) {
        this.TE = te;
    }

    setTissueParams(params) {
        this.tissueParams = { ...this.tissueParams, ...params };
        this.blochSolver = new BlochSolver(this.tissueParams);
        this.t2starModel = new T2StarModel({
            T2: this.tissueParams.T2,
            dB0: 0.02
        });
    }

    simulateSpinEcho(nPoints = 200) {
        this.signalHistory = [];
        this.timePoints = [];
        this.blochSolver.reset();
        
        const dt = this.TE * 2 / nPoints;
        
        for (let t = 0; t < this.TE * 2; t += dt) {
            if (t === 0) {
                this.blochSolver.applyPulse(this.flipAngle);
            }
            
            if (Math.abs(t - this.TE / 2) < dt / 2) {
                this.blochSolver.applyPulse(180);
            }
            
            this.blochSolver.relax(dt);
            
            const T2star = this.sequenceType === 'GRE' ? 
                this.t2starModel.calculateT2star() : this.tissueParams.T2;
            this.blochSolver.T2star = T2star;
            
            this.signalHistory.push(this.blochSolver.getTransverse());
            this.timePoints.push(t);
        }
        
        return { time: this.timePoints, signal: this.signalHistory };
    }

    simulateGradientEcho(nPoints = 200) {
        this.signalHistory = [];
        this.timePoints = [];
        this.blochSolver.reset();
        
        const dt = this.TE * 2 / nPoints;
        
        for (let t = 0; t < this.TE * 2; t += dt) {
            if (t === 0) {
                this.blochSolver.applyPulse(this.flipAngle);
            }
            
            const T2star = this.t2starModel.calculateT2star();
            this.blochSolver.T2star = T2star;
            this.blochSolver.relax(dt);
            
            this.signalHistory.push(this.blochSolver.getTransverse());
            this.timePoints.push(t);
        }
        
        return { time: this.timePoints, signal: this.signalHistory };
    }

    simulate(nPoints = 200) {
        if (this.sequenceType === 'SE') {
            return this.simulateSpinEcho(nPoints);
        } else {
            return this.simulateGradientEcho(nPoints);
        }
    }

    getEchoSignal() {
        const simulation = this.simulate();
        const echoIndex = Math.floor(this.timePoints.indexOf(this.TE));
        return echoIndex >= 0 ? this.signalHistory[echoIndex] : 0;
    }

    calculateSignalIntensities() {
        const { T1, T2, M0 } = this.tissueParams;
        const E1 = Math.exp(-this.TR / T1);
        const E2 = Math.exp(-this.TE / T2);
        
        const T1weighted = M0 * (1 - E1) * E2;
        const T2weighted = M0 * E2;
        
        const T2star = this.t2starModel.calculateT2star();
        const E2star = Math.exp(-this.TE / T2star);
        const T2starWeighted = this.sequenceType === 'GRE' ? 
            M0 * (1 - E1) * E2star : T2weighted;
        
        return {
            T1: T1weighted,
            T2: T2weighted,
            T2star: T2starWeighted,
            T2starValue: T2star
        };
    }

    exportSignalToTE(TEArray) {
        const results = [];
        const originalTE = this.TE;
        
        for (const te of TEArray) {
            this.TE = te;
            const intensities = this.calculateSignalIntensities();
            results.push({
                TE: te,
                T1: intensities.T1,
                T2: intensities.T2,
                T2star: intensities.T2star
            });
        }
        
        this.TE = originalTE;
        return results;
    }

    exportSignalToTR(TRArray) {
        const results = [];
        const originalTR = this.TR;
        
        for (const tr of TRArray) {
            this.TR = tr;
            const intensities = this.calculateSignalIntensities();
            results.push({
                TR: tr,
                T1: intensities.T1,
                T2: intensities.T2,
                T2star: intensities.T2star
            });
        }
        
        this.TR = originalTR;
        return results;
    }

    generateEchoTrain(etl = 8, esp = 10) {
        const echoTrain = [];
        
        for (let i = 1; i <= etl; i++) {
            const te = i * esp;
            this.TE = te;
            const intensities = this.calculateSignalIntensities();
            echoTrain.push({
                echoNumber: i,
                TE: te,
                T1: intensities.T1,
                T2: intensities.T2,
                T2star: intensities.T2star
            });
        }
        
        return echoTrain;
    }

    getSliceProfileIntensities(profile = null) {
        if (!profile) profile = this.sliceProfile.getFlipAngleProfile();
        
        const originalFA = this.flipAngle;
        const results = [];
        
        for (const point of profile) {
            this.flipAngle = point.flipAngle;
            const intensities = this.calculateSignalIntensities();
            results.push({
                z: point.z,
                normalized: point.normalized,
                flipAngle: point.flipAngle,
                T1: intensities.T1,
                T2: intensities.T2,
                T2star: intensities.T2star
            });
        }
        
        this.flipAngle = originalFA;
        return results;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        BlochSolver,
        T2StarModel,
        SliceProfile,
        SequenceSimulator
    };
}
