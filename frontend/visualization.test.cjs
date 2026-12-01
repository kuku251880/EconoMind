const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')

require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename,'utf8')
  const result = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
  module._compile(result.outputText,filename)
}

const { chartTimeline, parseRange } = require('./src/visualization/periods.ts')
const { snapshotSeries, filterSeries, groupCharts, initialFilters } = require('./src/visualization/model.ts')

test('quarterly and monthly timelines preserve missing observations',()=>{
  assert.deepEqual(chartTimeline([[{period:'2023-Q4',value:'1'},{period:'2024-Q2',value:'3'}]]),
    {labels:['2023-Q4','2024-Q1','2024-Q2'],values:[[1,null,3]]})
  assert.deepEqual(chartTimeline([[{period:'2024-02',value:'0'}]],{start:2024*12,end:2024*12+2}),
    {labels:['2024-01','2024-02','2024-03'],values:[[null,0,null]]})
  assert.equal(parseRange({start:'2025-Q4',end:'2025-02'}).valid,false)
})

test('uniform filters apply across frequencies and incomparable measures get separate axes',()=>{
  const row = (code,period,unit='%',region='中国') =>
    ({code,name:code,period,unit,region,value:1,source:'NBS',method:'definition'})
  const series = snapshotSeries({id:1,title:'Fixture',rows:[
    row('cpi_yoy','2025-01'),row('cpi_mom','2025-01'),row('core_yoy','2025-02'),
    row('ppi_yoy','2025'),row('gdp','2025-Q1','亿元'),row('other','2026-Q1','亿元','其他'),
  ]})
  const filtered = filterSeries(series,{...initialFilters,start:'2025',end:'2025',source:'NBS',region:'中国'})
  const groups = groupCharts(filtered,true)
  assert.equal(groups.length,4)
  assert.equal(groups.find(group=>group.members.length===2).members.every(item=>item.measure==='yoy'),true)
  assert.equal(groupCharts(filtered,false).length,5)
  assert.equal(filterSeries(series,{...initialFilters,frequency:'monthly'}).length,3)
})
