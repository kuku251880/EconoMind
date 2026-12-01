import { overviewAsOf, overviewMetrics } from '../data/overview'
import type { Overview } from './types'
export const web = { overview: async (): Promise<Overview> => ({ metrics: overviewMetrics, asOf: overviewAsOf }) }
