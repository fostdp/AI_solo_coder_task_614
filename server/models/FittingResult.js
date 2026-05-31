import mongoose from 'mongoose'

const fittingResultSchema = new mongoose.Schema({
  fitType: {
    type: String,
    required: true,
    enum: ['T1', 'T2', 'T2star']
  },
  tissueType: {
    type: String,
    required: true,
    enum: ['white_matter', 'gray_matter', 'csf', 'muscle', 'fat']
  },
  fittedValue: {
    type: Number,
    required: true
  },
  trueValue: {
    type: Number,
    required: true
  },
  M0: {
    type: Number
  },
  rSquared: {
    type: Number,
    required: true
  },
  iterations: {
    type: Number,
    required: true
  },
  error: {
    type: Number
  },
  dataPoints: {
    type: Number
  },
  parameters: {
    TR: Number,
    TE: Number,
    dB0_ppm: Number,
    sequenceType: String,
    flipAngle: Number
  },
  metadata: {
    computeTime: Number,
    workerId: String,
    timestamp: {
      type: Date,
      default: Date.now
    }
  },
  cacheKey: {
    type: String,
    unique: true,
    required: true
  }
}, {
  timestamps: true
})

fittingResultSchema.index({ cacheKey: 1 })
fittingResultSchema.index({ fitType: 1, tissueType: 1 })
fittingResultSchema.index({ createdAt: 1 }, { expireAfterSeconds: 86400 * 7 })

fittingResultSchema.statics.findByCacheKey = function (cacheKey) {
  return this.findOne({ cacheKey })
}

fittingResultSchema.statics.findRecentByType = function (fitType, limit = 10) {
  return this.find({ fitType })
    .sort({ createdAt: -1 })
    .limit(limit)
}

fittingResultSchema.statics.getStats = async function (fitType) {
  const pipeline = [
    { $match: { fitType } },
    {
      $group: {
        _id: '$tissueType',
        avgRSquared: { $avg: '$rSquared' },
        avgIterations: { $avg: '$iterations' },
        avgComputeTime: { $avg: '$metadata.computeTime' },
        count: { $sum: 1 }
      }
    }
  ]
  return this.aggregate(pipeline)
}

export default mongoose.model('FittingResult', fittingResultSchema)
