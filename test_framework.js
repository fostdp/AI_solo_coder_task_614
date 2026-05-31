/**
 * MRI Sequence Framework Test Suite
 * 测试新的MRI序列模拟框架功能
 */

const { BlochSolver, T2StarModel, SliceProfile, SequenceSimulator } = require('./public/mri_framework');

let testResults = {
    passed: 0,
    failed: 0,
    assertions: [],
    failures: []
};

function assert(condition, testName, expected, actual, detail = '') {
    if (condition) {
        testResults.passed++;
        testResults.assertions.push({
            status: 'PASS',
            name: testName,
            expected: expected,
            actual: actual,
            detail: detail
        });
    } else {
        testResults.failed++;
        const failure = {
            status: 'FAIL',
            name: testName,
            expected: expected,
            actual: actual,
            detail: detail
        };
        testResults.assertions.push(failure);
        testResults.failures.push(failure);
    }
}

function assertApprox(actual, expected, tolerance, testName, detail = '') {
    const diff = Math.abs(actual - expected);
    const condition = diff <= tolerance;
    assert(condition, testName, expected.toFixed(6), actual.toFixed(6), 
           detail + ` (差: ${diff.toFixed(6)}, 容差: ${tolerance})`);
}

function testBlochSolver() {
    console.log('\n' + '='.repeat(70));
    console.log('测试1: Bloch方程求解器 (BlochSolver)');
    console.log('='.repeat(70));

    const solver = new BlochSolver({ T1: 900, T2: 100, T2star: 50, M0: 1.0 });
    
    const initial = solver.getState();
    assertApprox(initial.z, 1.0, 1e-6, 
        '初始纵向磁化Mz = M0', 
        'Mz应该等于M0');
    
    assertApprox(initial.x, 0.0, 1e-6, 
        '初始横向磁化Mx = 0', 
        '平衡态无横向磁化');
    
    solver.applyPulse(90);
    const after90 = solver.getState();
    assertApprox(after90.z, 0.0, 1e-2, 
        '90°脉冲后Mz ≈ 0', 
        '纵向磁化被翻转到横向');
    
    assert(Math.sqrt(after90.x**2 + after90.y**2) > 0.9, 
        '90°脉冲后横向磁化 ≈ M0', 
        '> 0.9', 
        Math.sqrt(after90.x**2 + after90.y**2).toFixed(4));
    
    solver.reset();
    solver.applyPulse(180);
    const after180 = solver.getState();
    assertApprox(after180.z, -1.0, 1e-2, 
        '180°脉冲后Mz ≈ -M0', 
        '纵向磁化被完全反转');
    
    solver.reset();
    solver.applyPulse(90);
    const beforeRelax = solver.getTransverse();
    solver.relax(50);
    const afterRelax = solver.getTransverse();
    assert(afterRelax < beforeRelax, 
        '弛豫过程横向磁化衰减', 
        `${beforeRelax.toFixed(4)} → ${afterRelax.toFixed(4)}`, 
        'T2弛豫导致信号衰减');
    
    console.log(`BlochSolver测试: 通过 ${testResults.passed} 个断言`);
}

function testT2StarModel() {
    console.log('\n' + '='.repeat(70));
    console.log('测试2: T2*效应模型 (T2StarModel)');
    console.log('='.repeat(70));

    const model = new T2StarModel({ T2: 100, dB0_ppm: 0.1, T2prime: 60, B0: 3.0 });
    
    const T2star = model.calculateT2star();
    assert(T2star > 0 && T2star < 100, 
        'T2*值在合理范围内', 
        '0 < T2* < T2', 
        `T2* = ${T2star.toFixed(2)}ms`);
    
    const T2 = 100;
    assert(T2star < T2, 
        'T2* < T2', 
        'T2* = T2 || T2* < T2', 
        `T2* = ${T2star.toFixed(2)}ms, T2 = ${T2}ms`);
    
    const decayAtTE10 = model.signalDecay(10, T2star);
    const decayAtTE50 = model.signalDecay(50, T2star);
    const decayAtTE100 = model.signalDecay(100, T2star);
    
    assert(decayAtTE10 > decayAtTE50, 
        'T2*衰减随时间增加', 
        'S(10) > S(50)', 
        `${decayAtTE10.toFixed(4)} > ${decayAtTE50.toFixed(4)}`);
    
    assert(decayAtTE50 > decayAtTE100, 
        'T2*衰减随时间增加', 
        'S(50) > S(100)', 
        `${decayAtTE50.toFixed(4)} > ${decayAtTE100.toFixed(4)}`);
    
    const expectedDecay = Math.exp(-50 / T2star);
    assertApprox(decayAtTE50, expectedDecay, 1e-6, 
        'T2*衰减符合指数函数', 
        `理论值: ${expectedDecay.toFixed(6)}`);
    
    const breakdown = model.getT2ContributionBreakdown();
    assert(breakdown.T2star > 0, 
        'T2*分解结果有效', 
        'T2* > 0', 
        `T2* = ${breakdown.T2star.toFixed(2)}ms`);
    
    assert(Math.abs(breakdown.contribution_T2 + 
                    breakdown.contribution_T2prime + 
                    breakdown.contribution_B0 - 1.0) < 0.5, 
        'T2*贡献分量之和≈1.0', 
        '分量和 ≈ 1.0', 
        `分量和 = ${(breakdown.contribution_T2 + 
          breakdown.contribution_T2prime + 
          breakdown.contribution_B0).toFixed(4)}`);
    
    const dist = model.generateB0Distribution(50, 'gaussian');
    assert(dist.length === 50, 
        'B0分布样本数正确', 
        '50个样本', 
        `${dist.length}个样本`);
    
    const meanB0 = dist.reduce((a, b) => a + b, 0) / dist.length;
    assert(Math.abs(meanB0) < 1e-5, 
        'B0分布均值≈0', 
        '|mean| < 1e-5', 
        `mean = ${meanB0.toFixed(8)}`);
    
    console.log(`T2StarModel测试: 通过 ${testResults.passed} 个断言`);
}

function testSliceProfile() {
    console.log('\n' + '='.repeat(70));
    console.log('测试3: 层选轮廓模型 (SliceProfile)');
    console.log('='.repeat(70));

    const profile = new SliceProfile({
        sliceThickness: 0.005,
        targetFlipAngle: 90,
        nLobes: 3
    });
    
    const centerFA = profile.calculateFlipAngle(0);
    assert(centerFA > 0, 
        '层中心翻转角 > 0', 
        'FA > 0', 
        `FA(0) = ${centerFA.toFixed(2)}°`);
    
    const profileData = profile.getFlipAngleProfile();
    assert(profileData.length === 101, 
        '层选轮廓点数正确', 
        '101个点', 
        `${profileData.length}个点`);
    
    const maxFA = Math.max(...profileData.map(p => p.flipAngle));
    assertApprox(maxFA, 90, 5, 
        '最大翻转角接近目标值90°', 
        `目标: 90°`);
    
    const uniformity = profile.calculateUniformity(profileData);
    assert(uniformity.mean > 70 && uniformity.mean < 110, 
        '层内平均翻转角在合理范围', 
        '70-110°', 
        `mean = ${uniformity.mean.toFixed(2)}°`);
    
    assert(uniformity.uniformity > 50, 
        '翻转角均匀性 > 50%', 
        'uniformity > 50%', 
        `${uniformity.uniformity.toFixed(1)}%`);
    
    const waveform = profile.getPulseTimeDomain(100);
    assert(waveform.length === 100, 
        '脉冲时域波形点数正确', 
        '100个点', 
        `${waveform.length}个点`);
    
    const centerIndex = Math.floor(waveform.length / 2);
    const centerAmplitude = waveform[centerIndex].amplitude;
    assert(centerAmplitude > 0.5, 
        '脉冲中心振幅最大', 
        '中心振幅 > 0.5', 
        `中心振幅 = ${centerAmplitude.toFixed(4)}`);
    
    const calcThickness = profile.getSliceThicknessFromProfile(0.5);
    assert(calcThickness > 0.001 && calcThickness < 0.02, 
        '计算层厚在合理范围', 
        '1-20mm', 
        `${(calcThickness * 1000).toFixed(2)}mm`);
    
    console.log(`SliceProfile测试: 通过 ${testResults.passed} 个断言`);
}

function testSequenceSimulator() {
    console.log('\n' + '='.repeat(70));
    console.log('测试4: 序列模拟器 (SequenceSimulator)');
    console.log('='.repeat(70));

    const simulator = new SequenceSimulator({
        TR: 2000,
        TE: 100,
        T1: 900,
        T2: 100,
        sequenceType: 'SE'
    });
    
    const intensities = simulator.calculateSignalIntensities();
    assert(intensities.T1 > 0 && intensities.T1 < 1, 
        'T1加权信号在0-1范围内', 
        '0 < S < 1', 
        `S_T1 = ${intensities.T1.toFixed(4)}`);
    
    assert(intensities.T2 > 0 && intensities.T2 < 1, 
        'T2加权信号在0-1范围内', 
        '0 < S < 1', 
        `S_T2 = ${intensities.T2.toFixed(4)}`);
    
    const teValues = [10, 30, 50, 70, 100, 150];
    const teExport = simulator.exportSignalToTE(teValues);
    
    assert(teExport.length === teValues.length, 
        'TE导出数据点数匹配', 
        `${teValues.length}个点`, 
        `${teExport.length}个点`);
    
    for (let i = 1; i < teExport.length; i++) {
        assert(teExport[i].T2 < teExport[i-1].T2, 
            `TE=${teExport[i].TE}ms信号 < TE=${teExport[i-1].TE}ms信号`, 
            '信号递减', 
            `S(${teExport[i].TE})=${teExport[i].T2.toFixed(4)} < S(${teExport[i-1].TE})=${teExport[i-1].T2.toFixed(4)}`);
    }
    
    const trValues = [200, 500, 1000, 2000, 3000];
    const trExport = simulator.exportSignalToTR(trValues);
    
    assert(trExport.length === trValues.length, 
        'TR导出数据点数匹配', 
        `${trValues.length}个点`, 
        `${trExport.length}个点`);
    
    for (let i = 1; i < trExport.length; i++) {
        assert(trExport[i].T1 > trExport[i-1].T1, 
            `TR=${trExport[i].TR}ms信号 > TR=${trExport[i-1].TR}ms信号`, 
            'T1信号递增', 
            `S(${trExport[i].TR})=${trExport[i].T1.toFixed(4)} > S(${trExport[i-1].TR})=${trExport[i-1].T1.toFixed(4)}`);
    }
    
    simulator.setSequenceType('GRE');
    const greIntensities = simulator.calculateSignalIntensities();
    assert(greIntensities.T2star < greIntensities.T2, 
        'GRE序列T2*信号 < T2信号', 
        'S_T2* < S_T2', 
        `S_T2*=${greIntensities.T2star.toFixed(4)} < S_T2=${greIntensities.T2.toFixed(4)}`);
    
    simulator.setSequenceType('SE');
    const seSimulation = simulator.simulateSpinEcho(100);
    assert(seSimulation.time.length === 100, 
        'SE模拟时间点数正确', 
        '100个点', 
        `${seSimulation.time.length}个点`);
    
    const echoIndex = Math.floor(seSimulation.time.length / 2);
    assert(seSimulation.signal[echoIndex] > 0.1, 
        '回波时刻信号强度 > 0.1', 
        'S > 0.1', 
        `S(TE) = ${seSimulation.signal[echoIndex].toFixed(4)}`);
    
    simulator.setSequenceType('GRE');
    const greSimulation = simulator.simulateGradientEcho(100);
    assert(greSimulation.signal[echoIndex] < seSimulation.signal[echoIndex], 
        'GRE回波信号 < SE回波信号', 
        'S_GRE < S_SE', 
        `S_GRE=${greSimulation.signal[echoIndex].toFixed(4)} < S_SE=${seSimulation.signal[echoIndex].toFixed(4)}`);
    
    const echoTrain = simulator.generateEchoTrain(8, 20);
    assert(echoTrain.length === 8, 
        '回波链长度正确', 
        '8个回波', 
        `${echoTrain.length}个回波`);
    
    for (let i = 1; i < echoTrain.length; i++) {
        assert(echoTrain[i].T2 < echoTrain[i-1].T2, 
            `回波链第${i+1}个信号 < 第${i}个`, 
            '信号递减', 
            `Echo${i+1}=${echoTrain[i].T2.toFixed(4)} < Echo${i}=${echoTrain[i-1].T2.toFixed(4)}`);
    }
    
    const sliceIntensities = simulator.getSliceProfileIntensities();
    assert(sliceIntensities.length > 0, 
        '层选轮廓信号数据有效', 
        '长度 > 0', 
        `${sliceIntensities.length}个点`);
    
    const centerSliceSignal = sliceIntensities[Math.floor(sliceIntensities.length / 2)];
    assert(centerSliceSignal.T1 > 0, 
        '层中心T1信号有效', 
        'S > 0', 
        `S = ${centerSliceSignal.T1.toFixed(4)}`);
    
    console.log(`SequenceSimulator测试: 通过 ${testResults.passed} 个断言`);
}

function testNumericalValidation() {
    console.log('\n' + '='.repeat(70));
    console.log('测试5: 数值验证与理论值对比');
    console.log('='.repeat(70));

    const simulator = new SequenceSimulator({
        TR: 2000,
        TE: 100,
        T1: 900,
        T2: 100,
        M0: 1.0,
        sequenceType: 'SE'
    });
    
    const { T1, T2 } = simulator.calculateSignalIntensities();
    
    const expectedT1 = 1.0 * (1 - Math.exp(-2000/900)) * Math.exp(-100/100);
    assertApprox(T1, expectedT1, 1e-4, 
        'T1加权信号理论验证', 
        `理论值: ${expectedT1.toFixed(6)}`);
    
    const expectedT2 = 1.0 * Math.exp(-100/100);
    assertApprox(T2, expectedT2, 1e-4, 
        'T2加权信号理论验证', 
        `理论值: ${expectedT2.toFixed(6)}`);
    
    simulator.setTE(50);
    const signal50 = simulator.calculateSignalIntensities().T2;
    const expected50 = Math.exp(-50/100);
    assertApprox(signal50, expected50, 1e-4, 
        'TE=50ms T2信号验证', 
        `理论值: ${expected50.toFixed(6)}`);
    
    simulator.setTE(0);
    const signal0 = simulator.calculateSignalIntensities().T2;
    assertApprox(signal0, 1.0, 1e-4, 
        'TE=0ms时信号 = M0', 
        '理论值: 1.0');
    
    simulator.setTR(0);
    simulator.setTE(10);
    const signalTR0 = simulator.calculateSignalIntensities().T1;
    assertApprox(signalTR0, 0.0, 1e-4, 
        'TR=0ms时T1信号 = 0', 
        '理论值: 0.0');
    
    console.log(`数值验证测试: 通过 ${testResults.passed} 个断言`);
}

async function runAllTests() {
    console.log('╔══════════════════════════════════════════════════════════════════╗');
    console.log('║          MRI序列模拟框架 - 功能验证测试套件                     ║');
    console.log('╚══════════════════════════════════════════════════════════════════╝');
    console.log(`\n测试时间: ${new Date().toISOString()}`);

    testBlochSolver();
    testT2StarModel();
    testSliceProfile();
    testSequenceSimulator();
    testNumericalValidation();

    console.log('\n' + '='.repeat(70));
    console.log('测试结果汇总');
    console.log('='.repeat(70));
    console.log(`总断言数: ${testResults.passed + testResults.failed}`);
    console.log(`通过: ${testResults.passed}`);
    console.log(`失败: ${testResults.failed}`);
    console.log(`通过率: ${((testResults.passed / (testResults.passed + testResults.failed)) * 100).toFixed(1)}%`);

    if (testResults.failures.length > 0) {
        console.log('\n' + '-'.repeat(70));
        console.log('失败用例明细:');
        console.log('-'.repeat(70));
        testResults.failures.forEach((f, i) => {
            console.log(`\n[${i + 1}] ${f.name}`);
            console.log(`    期望: ${f.expected}`);
            console.log(`    实际: ${f.actual}`);
            if (f.detail) console.log(`    详情: ${f.detail}`);
        });
    }

    console.log('\n' + '='.repeat(70));

    return testResults.failed === 0;
}

runAllTests().then(success => {
    process.exit(success ? 0 : 1);
}).catch(error => {
    console.error('测试执行失败:', error);
    process.exit(1);
});
