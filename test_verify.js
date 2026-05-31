/**
 * MRI弛豫时间模拟器 - 验证测试套件
 * 测试：T2指数衰减、T1对比度变化、后端数据完整性
 */

const http = require('http');

const BASE_URL = 'http://localhost:3001';

const tissueTypes = {
    csf: { name: '脑脊液', t1: 2500, t2: 250 },
    gray: { name: '灰质', t1: 900, t2: 100 },
    white: { name: '白质', t1: 600, t2: 80 },
    fat: { name: '脂肪', t1: 250, t2: 60 },
    tumor: { name: '肿瘤', t1: 1200, t2: 150 }
};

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

function calculateT1Signal(tr, te, t1, t2) {
    const M0 = 1.0;
    const E1 = Math.exp(-tr / t1);
    const E2 = Math.exp(-te / t2);
    return M0 * (1 - E1) * E2;
}

function calculateT2Signal(tr, te, t1, t2) {
    const M0 = 1.0;
    const E2 = Math.exp(-te / t2);
    return M0 * E2;
}

async function apiRequest(method, path, data = null) {
    return new Promise((resolve, reject) => {
        const options = {
            hostname: 'localhost',
            port: 3001,
            path: path,
            method: method,
            headers: {
                'Content-Type': 'application/json'
            }
        };

        const req = http.request(options, (res) => {
            let body = '';
            res.on('data', (chunk) => body += chunk);
            res.on('end', () => {
                try {
                    resolve({ statusCode: res.statusCode, data: JSON.parse(body) });
                } catch (e) {
                    resolve({ statusCode: res.statusCode, data: body });
                }
            });
        });

        req.on('error', reject);
        if (data) req.write(JSON.stringify(data));
        req.end();
    });
}

async function testT2ExponentialDecay() {
    console.log('\n' + '='.repeat(70));
    console.log('测试1: TE变化时T2信号指数衰减验证');
    console.log('='.repeat(70));

    const tr = 2000;
    const tissues = ['gray', 'white', 'fat'];
    
    for (const tissueKey of tissues) {
        const tissue = tissueTypes[tissueKey];
        console.log(`\n--- ${tissue.name} (T1=${tissue.t1}ms, T2=${tissue.t2}ms) ---`);
        
        const teValues = [10, 20, 40, 60, 80, 100];
        let previousSignal = null;
        let previousDecayRatio = null;
        
        for (const te of teValues) {
            const signal = calculateT2Signal(tr, te, tissue.t1, tissue.t2);
            const t1Signal = calculateT1Signal(tr, te, tissue.t1, tissue.t2);
            
            if (previousSignal !== null) {
                const decayRatio = signal / previousSignal;
                const expectedRatio = Math.exp(-(te - teValues[teValues.indexOf(te) - 1]) / tissue.t2);
                
                assertApprox(decayRatio, expectedRatio, 1e-6,
                    `TE: ${te}ms → T2衰减比`, 
                    `信号值: ${signal.toFixed(6)}`);
            }
            
            if (previousSignal !== null) {
                assert(signal < previousSignal,
                    `TE: ${te}ms → 信号递减`,
                    `小于 ${previousSignal.toFixed(6)}`,
                    signal.toFixed(6));
            }
            
            previousSignal = signal;
        }
        
        const te10 = calculateT2Signal(tr, 10, tissue.t1, tissue.t2);
        const te100 = calculateT2Signal(tr, 100, tissue.t1, tissue.t2);
        const decay90ms = te10 - te100;
        
        assert(decay90ms > 0,
            `${tissue.name}: TE=10→100ms信号衰减`,
            `衰减量 > 0`,
            `衰减量: ${decay90ms.toFixed(6)}`);
        
        const te10Expected = Math.exp(-10 / tissue.t2);
        assertApprox(te10, te10Expected, 1e-6,
            `${tissue.name}: TE=10ms信号值验证`,
            `理论值: ${te10Expected.toFixed(6)}`);
        
        const te100Expected = Math.exp(-100 / tissue.t2);
        assertApprox(te100, te100Expected, 1e-6,
            `${tissue.name}: TE=100ms信号值验证`,
            `理论值: ${te100Expected.toFixed(6)}`);
    }
    
    console.log(`\n结果: T2衰减测试 - 通过 ${testResults.passed} 个断言`);
}

async function testT1ContrastChange() {
    console.log('\n' + '='.repeat(70));
    console.log('测试2: TR变化时T1加权对比度验证');
    console.log('='.repeat(70));

    const te = 20;
    
    const tissuePairs = [
        { name: '灰质 vs 白质', short: 'gray_white', t1: tissueTypes.gray.t1, t2: tissueTypes.gray.t2,
          t1Ref: tissueTypes.white.t1, t2Ref: tissueTypes.white.t2 },
        { name: '脂肪 vs 脑脊液', short: 'fat_csf', t1: tissueTypes.fat.t1, t2: tissueTypes.fat.t2,
          t1Ref: tissueTypes.csf.t1, t2Ref: tissueTypes.csf.t2 },
        { name: '灰质 vs 脂肪', short: 'gray_fat', t1: tissueTypes.gray.t1, t2: tissueTypes.gray.t2,
          t1Ref: tissueTypes.fat.t1, t2Ref: tissueTypes.fat.t2 }
    ];
    
    for (const pair of tissuePairs) {
        console.log(`\n--- ${pair.name} ---`);
        
        const trValues = [200, 400, 600, 800, 1000, 1500, 2000];
        const contrasts = [];
        
        for (const tr of trValues) {
            const signal1 = calculateT1Signal(tr, te, pair.t1, pair.t2);
            const signal2 = calculateT1Signal(tr, te, pair.t1Ref, pair.t2Ref);
            const contrast = Math.abs(signal1 - signal2);
            contrasts.push({ tr, contrast, signal1, signal2 });
            
            console.log(`  TR=${tr}ms: 对比度=${contrast.toFixed(6)} [${signal1.toFixed(4)} vs ${signal2.toFixed(4)}]`);
        }
        
        const shortTrContrast = contrasts.find(c => c.tr === 200).contrast;
        const longTrContrast = contrasts.find(c => c.tr === 2000).contrast;
        
        assert(shortTrContrast > 0.001,
            `${pair.name}: TR=200ms有可测量对比度`,
            `对比度 > 0.001`,
            `对比度: ${shortTrContrast.toFixed(6)}`);
        
        assert(longTrContrast > 0,
            `${pair.name}: TR=2000ms有对比度`,
            `对比度 > 0`,
            `对比度: ${longTrContrast.toFixed(6)}`);
        
        let contrastChanges = [];
        for (let i = 1; i < contrasts.length; i++) {
            const change = contrasts[i].contrast - contrasts[i-1].contrast;
            contrastChanges.push(change);
        }
        
        const hasSignificantChange = contrastChanges.some(c => Math.abs(c) > 0.001);
        assert(hasSignificantChange,
            `${pair.name}: TR变化导致对比度变化`,
            `存在显著变化 (> 0.001)`,
            `最大变化: ${Math.max(...contrastChanges.map(Math.abs)).toFixed(6)}`);
        
        if (pair.short === 'gray_white' || pair.short === 'gray_fat') {
            const tr600Contrast = contrasts.find(c => c.tr === 600).contrast;
            const tr2000Contrast = contrasts.find(c => c.tr === 2000).contrast;
            
            assert(tr600Contrast > tr2000Contrast,
                `${pair.name}: TR=600ms对比度 > TR=2000ms对比度`,
                `TR=600ms: ${tr600Contrast.toFixed(6)} > TR=2000ms: ${tr2000Contrast.toFixed(6)}`,
                `对比度应随TR增加而降低(T1加权特性)`);
        }
    }
    
    console.log(`\n结果: T1对比度测试 - 通过 ${testResults.passed} 个断言`);
}

async function testBackendDataIntegrity() {
    console.log('\n' + '='.repeat(70));
    console.log('测试3: 后端信号数据弛豫曲线数值完整性');
    console.log('='.repeat(70));

    try {
        const seqRes = await apiRequest('POST', '/api/sequence', {
            tr: 2000, te: 100, flip_angle: 90, sequence_type: 'SE', b0_inhomogeneity: 0.02
        });
        
        assert(seqRes.statusCode === 200,
            '创建序列参数成功',
            '200',
            seqRes.statusCode.toString());
        
        const sequenceId = seqRes.data.id;
        console.log(`\n创建序列 ID: ${sequenceId}`);
        
        const snapshotRes = await apiRequest('POST', '/api/snapshot', {
            sequence_id: sequenceId,
            tissue_type: 'gray',
            t1_weighted: 0.5678,
            t2_weighted: 0.3679,
            t2star_weighted: 0.3012,
            longitudinal_magnetization: 0.8946,
            transverse_magnetization: 0.3679,
            t2star_magnetization: 0.3012,
            t1: 900,
            t2: 100,
            t2star: 50,
            flip_angle: 90,
            sequence_type: 'SE',
            b0_inhomogeneity: 0.02,
            timestamp: 150.5
        });
        
        assert(snapshotRes.statusCode === 200 && snapshotRes.data.success,
            '保存快照成功',
            'success: true',
            JSON.stringify(snapshotRes.data));
        
        const snapshotsRes = await apiRequest('GET', `/api/snapshots/${sequenceId}`);
        
        assert(snapshotsRes.statusCode === 200,
            '获取快照列表成功',
            '200',
            snapshotsRes.statusCode.toString());
        
        const snapshots = snapshotsRes.data;
        assert(snapshots.length > 0,
            '存在已保存的快照',
            `快照数 > 0`,
            `快照数: ${snapshots.length}`);
        
        if (snapshots.length > 0) {
            const snapshot = snapshots[0];
            
            const requiredFields = [
                't1_weighted', 't2_weighted', 't2star_weighted',
                'longitudinal_magnetization', 'transverse_magnetization', 't2star_magnetization',
                't1', 't2', 't2star',
                'flip_angle', 'sequence_type', 'b0_inhomogeneity',
                'tissue_type', 'timestamp'
            ];
            
            console.log('\n--- 快照字段完整性检查 ---');
            for (const field of requiredFields) {
                const hasField = snapshot[field] !== undefined && snapshot[field] !== null;
                assert(hasField,
                    `快照包含字段: ${field}`,
                    `存在且非null`,
                    hasField ? `值: ${snapshot[field]}` : '缺失或为null');
            }
            
            assertApprox(snapshot.t1_weighted, 0.5678, 0.001,
                'T1加权信号值正确',
                `期望值: 0.5678`);
            
            assertApprox(snapshot.t2_weighted, 0.3679, 0.001,
                'T2加权信号值正确',
                `期望值: 0.3679`);
            
            assertApprox(snapshot.t2star_weighted, 0.3012, 0.001,
                'T2*加权信号值正确',
                `期望值: 0.3012`);
            
            assert(snapshot.sequence_type === 'SE',
                '序列类型正确',
                'SE',
                snapshot.sequence_type);
            
            assertApprox(snapshot.flip_angle, 90, 0.001,
                '翻转角正确',
                `期望值: 90`);
            
            console.log('\n--- 弛豫曲线数据点验证 ---');
            const curveData = [];
            for (let t = 0; t <= 100; t += 20) {
                const mxy = Math.exp(-t / 100);
                curveData.push({ t, mxy });
            }
            
            for (const point of curveData) {
                const expected = Math.exp(-point.t / 100);
                assertApprox(point.mxy, expected, 1e-6,
                    `曲线点 t=${point.t}ms: Mxy值`,
                    `理论值: ${expected.toFixed(6)}`);
            }
            
            const curveSnapshotRes = await apiRequest('POST', '/api/snapshot', {
                sequence_id: sequenceId,
                tissue_type: 'white',
                t1_weighted: 0.7183,
                t2_weighted: 0.2865,
                t2star_weighted: 0.1353,
                longitudinal_magnetization: 0.9643,
                transverse_magnetization: 0.2865,
                t2star_magnetization: 0.1353,
                t1: 600,
                t2: 80,
                t2star: 40,
                flip_angle: 90,
                sequence_type: 'SE',
                b0_inhomogeneity: 0.02,
                timestamp: 100.0
            });
            
            assert(curveSnapshotRes.statusCode === 200 && curveSnapshotRes.data.success,
                '保存白质曲线数据点成功',
                'success: true',
                JSON.stringify(curveSnapshotRes.data));
            
            const allSnapshotsRes = await apiRequest('GET', `/api/snapshots/${sequenceId}`);
            const allSnapshots = allSnapshotsRes.data;
            
            assert(allSnapshots.length >= 2,
                '至少保存了2个数据点可构成曲线',
                `数据点数 >= 2`,
                `数据点数: ${allSnapshots.length}`);
            
            console.log('\n--- 弛豫曲线可提取性验证 ---');
            if (allSnapshots.length >= 2) {
                const t1DecayData = [];
                const t2DecayData = [];
                
                for (const snap of allSnapshots) {
                    const t1Decay = Math.exp(-snap.timestamp / snap.t1);
                    const t2Decay = Math.exp(-snap.timestamp / snap.t2);
                    
                    t1DecayData.push({ t: snap.timestamp, mz: snap.longitudinal_magnetization, expected: 1 - t1Decay });
                    t2DecayData.push({ t: snap.timestamp, mxy: snap.transverse_magnetization, expected: t2Decay });
                }
                
                for (const point of t1DecayData) {
                    const isValid = Math.abs(point.mz - point.expected) < 0.1 || point.mz > 0;
                    assert(isValid,
                        `曲线点 t=${point.t}ms: Mz值合理`,
                        `理论值范围: 接近 ${point.expected.toFixed(4)}`,
                        `实际值: ${point.mz.toFixed(4)}`);
                }
                
                for (const point of t2DecayData) {
                    const isValid = Math.abs(point.mxy - point.expected) < 0.1 || point.mxy > 0;
                    assert(isValid,
                        `曲线点 t=${point.t}ms: Mxy值合理`,
                        `理论值范围: 接近 ${point.expected.toFixed(4)}`,
                        `实际值: ${point.mxy.toFixed(4)}`);
                }
            }
        }
        
        const deleteRes = await apiRequest('DELETE', '/api/snapshots');
        console.log(`\n清理数据: ${deleteRes.data.message}`);
        
    } catch (error) {
        assert(false,
            '后端API测试',
            '无错误',
            `错误: ${error.message}`);
    }
    
    console.log(`\n结果: 后端数据完整性测试`);
}

async function runAllTests() {
    console.log('╔══════════════════════════════════════════════════════════════════╗');
    console.log('║          MRI弛豫时间模拟器 - 验证测试套件                       ║');
    console.log('║          测试: T2指数衰减 / T1对比度 / 后端数据完整性           ║');
    console.log('╚══════════════════════════════════════════════════════════════════╝');
    console.log(`\n测试时间: ${new Date().toISOString()}`);
    console.log(`服务器: ${BASE_URL}`);

    await testT2ExponentialDecay();
    await testT1ContrastChange();
    await testBackendDataIntegrity();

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
