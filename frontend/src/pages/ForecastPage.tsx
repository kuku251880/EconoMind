import { useLanguage } from '../i18n'
import { ModulePlaceholder } from './ModulePlaceholder'

export function ForecastPage() {
  const { t } = useLanguage()
  return (
    <ModulePlaceholder
      title={['预测中心', 'Forecasting']}
      description={['四期线性趋势与上一季度基线，在同一批季度上回测比较。', 'Four-period linear trend against a previous-quarter baseline, scored on the same quarters.']}
      status={['部分可用 · 当前入口在经济分析页', 'Partial · currently inside economic analysis']}
      where={[
        '回测需要连续四个季度以及目标季度的实际值。选择连续序列后，经济分析页底部会显示同批回测的 MAE、RMSE 与下一期估计。',
        'Backtesting needs four consecutive quarters plus the actual value in the target quarter. With a continuous series selected, the MAE, RMSE and next-quarter estimate appear at the bottom of economic analysis.',
      ]}
      to="/analysis"
      cta={['前往经济分析', 'Open economic analysis']}
    />
  )
}
