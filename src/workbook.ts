import { zipSync, strToU8, type Zippable } from 'fflate'
import { limits, pointName, units, sources, measures, type RecordEntry } from './model'
import { stepTitle } from './labels'
import type { Project } from './storage'
import type { Mission } from './mission'

const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const root = 'http://schemas.openxmlformats.org/package/2006/relationships'
const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
const esc = (s: string) =>
  s
    .slice(0, 32760)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\ufffe\uffff]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
type Row = (string | number | undefined)[]
const style =
  '<styleSheet xmlns="' +
  main +
  '"><fonts count="4">' +
  ['273249', 'FFFFFF', '007458', 'AF3025']
    .map(
      (c, i) =>
        '<font><name val="Microsoft YaHei"/><sz val="11"/><color rgb="FF' +
        c +
        '"/>' +
        (i ? '<b/>' : '') +
        '</font>'
    )
    .join('') +
  '</fonts><fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
  ['153456', 'E2F7ED', 'FFEBE7', 'F2F6FB']
    .map(
      (c) =>
        '<fill><patternFill patternType="solid"><fgColor rgb="FF' +
        c +
        '"/><bgColor indexed="64"/></patternFill></fill>'
    )
    .join('') +
  '</fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5">' +
  [0, 1, 2, 3, 0]
    .map(
      (v, i) =>
        '<xf numFmtId="0" fontId="' +
        v +
        '" fillId="' +
        (i ? i + 1 : 0) +
        '" borderId="0" xfId="0" applyFill="1" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
    )
    .join('') +
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
const label = (x: number) => String.fromCharCode(65 + x)
function sheet(widths: number[], rows: Row[]) {
  const end = label(widths.length - 1) + rows.length
  const cols = widths
    .map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>')
    .join('')
  const data = rows
    .map((row, i) => {
      const cells = row
        .map((v, j) => {
          const style = i === 0 ? 1 : v === '通过' ? 2 : v === '异常' ? 3 : i % 2 ? 0 : 4
          const c = '<c r="' + label(j) + (i + 1) + '" s="' + style + '"'
          return typeof v === 'number'
            ? c + '><v>' + v + '</v></c>'
            : c + ' t="inlineStr"><is><t xml:space="preserve">' + esc(v ?? '') + '</t></is></c>'
        })
        .join('')
      return '<row r="' + (i + 1) + '"' + (i ? '' : ' ht="32" customHeight="1"') + '>' + cells + '</row>'
    })
    .join('')
  return strToU8(
    '<worksheet xmlns="' +
      main +
      '"><dimension ref="A1:' +
      end +
      '"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="25"/><cols>' +
      cols +
      '</cols><sheetData>' +
      data +
      '</sheetData><autoFilter ref="A1:' +
      end +
      '"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>'
  )
}
export function workbook(p: Project, h: RecordEntry[], m?: Mission) {
  const rows: Row[] = [
    [
      '编号',
      '时间 · UTC',
      '测量',
      '信号端',
      '参考端',
      '判据',
      '读数',
      '单位',
      '判定',
      '来源',
      '仪表',
      '工况',
      '依据',
    ],
  ]
  const raw: Row[] = [
    ['编号', '用途', '来源', '时间 · UTC', '仪表', '通道', '项目', '读数', '单位', '方式', '采集编号'],
  ]
  const latest = new Map<string, RecordEntry>()
  h.forEach((r, i) => {
    const id = 'E' + (i + 1),
      s = r.step
    latest.set(s.id, r)
    rows.push([
      id,
      r.when,
      stepTitle(s),
      pointName(s.point),
      pointName(s.ground),
      limits(s),
      r.value,
      units(s),
      r.verdict,
      sources[r.mode],
      r.device,
      r.setup,
      s.basis,
    ])
    if (r.capture)
      r.capture.readings.forEach((x, j) =>
        raw.push([
          id,
          j ? '辅助' : '判定',
          sources[r.mode],
          new Date(x.at).toISOString(),
          x.model,
          x.channel,
          x.label,
          x.value,
          x.unit,
          r.capture!.parallel ? '软件并发' : '顺序',
          r.capture!.job,
        ])
      )
    else
      raw.push([
        id,
        '判定',
        sources[r.mode],
        r.when,
        r.device,
        undefined,
        measures[s.quantity].label,
        r.value,
        units(s),
        '单项',
      ])
  })
  const primary = p.steps.map((s) => latest.get(s.id))
  const summary: Row[] = [
    ['Probe · 调试报告', '工程与结果'],
    ['工程', p.board.name],
    ['来源', m ? sources[m.mode] : '全部记录，见逐条来源'],
    ['版本', p.conditions?.revision],
    ['序列号', p.conditions?.serial],
    ['导出时间', new Date().toISOString()],
    ['调试目标', m?.goal],
    ['功能验收', m ? m.proof || '待验证' : '见各轮记录'],
    ['判定方法', '当前测试项取最后一次主读数，辅助读数不参与合格判定。'],
    ['记录条数', h.length],
    ...['通过', '异常', '待确认', '未测'].map((v) => [
      v,
      primary.filter((r) => (r?.verdict || '未测') === v).length,
    ]),
  ]
  const names = ['概览', '测试记录', '仪器明细']
  const files: Zippable = {
    '[Content_Types].xml': strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' +
        type +
        'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' +
        type +
        'styles+xml"/>' +
        names
          .map(
            (_, i) =>
              '<Override PartName="/xl/worksheets/sheet' +
              (i + 1) +
              '.xml" ContentType="' +
              type +
              'worksheet+xml"/>'
          )
          .join('') +
        '</Types>'
    ),
    '_rels/.rels': strToU8(
      '<Relationships xmlns="' +
        root +
        '"><Relationship Id="rId1" Type="' +
        rel +
        '/officeDocument" Target="xl/workbook.xml"/></Relationships>'
    ),
    'xl/workbook.xml': strToU8(
      '<workbook xmlns="' +
        main +
        '" xmlns:r="' +
        rel +
        '"><sheets>' +
        names
          .map(
            (name, i) => '<sheet name="' + name + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'
          )
          .join('') +
        '</sheets></workbook>'
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<Relationships xmlns="' +
        root +
        '">' +
        names
          .map(
            (_, i) =>
              '<Relationship Id="rId' +
              (i + 1) +
              '" Type="' +
              rel +
              '/worksheet" Target="worksheets/sheet' +
              (i + 1) +
              '.xml"/>'
          )
          .join('') +
        '<Relationship Id="rId4" Type="' +
        rel +
        '/styles" Target="styles.xml"/></Relationships>'
    ),
    'xl/styles.xml': strToU8(style),
    'xl/worksheets/sheet1.xml': sheet([25, 76], summary),
    'xl/worksheets/sheet2.xml': sheet([10, 30, 23, 24, 20, 25, 15, 12, 13, 14, 25, 32, 55], rows),
    'xl/worksheets/sheet3.xml': sheet([10, 12, 14, 30, 24, 10, 24, 15, 11, 18, 40], raw),
  }
  return zipSync(files, { level: 3 })
}
