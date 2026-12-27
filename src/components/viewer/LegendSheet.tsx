import type { Legend } from '../../types/unitData'
import { BottomSheet } from '../common/BottomSheet'

interface LegendSheetProps {
  open: boolean
  legend: Legend | null
  onClose: () => void
  zIndex?: number
  topLayer?: boolean
}

interface LegendSection {
  title: string
  hint: string
  entries: [string, string][]
}

export function LegendSheet({ open, legend, onClose, zIndex, topLayer }: LegendSheetProps) {
  const sections: LegendSection[] = legend
    ? [
        {
          title: 'Fluids',
          hint: 'Fluid code in a line number, e.g. 8"-HC-1002-CS',
          entries: Object.entries(legend.fluids),
        },
        {
          title: 'Insulation',
          hint: 'Insulation code in a line number',
          entries: Object.entries(legend.insulation),
        },
        {
          title: 'ISA Instrument Prefixes',
          hint: 'Tag prefix → instrument type',
          entries: Object.entries(legend.isaPrefixes),
        },
      ]
    : []

  const isEmpty = sections.every((section) => section.entries.length === 0)

  return (
    <BottomSheet
      open={open}
      title="Legend / Line Decoder"
      subtitle="Decoded from unit-data/legend.json"
      onClose={onClose}
      zIndex={zIndex}
      topLayer={topLayer}
    >
      {!legend || isEmpty ? (
        <p className="sheet-empty">legend.json has no fluids, insulation or ISA prefix entries.</p>
      ) : (
        sections.map((section) => (
          <section key={section.title} className="legend-section">
            <h3 className="legend-section__title">{section.title}</h3>
            <p className="legend-section__hint">{section.hint}</p>
            <ul className="legend-list">
              {section.entries.map(([code, meaning]) => (
                <li key={code} className="legend-row">
                  <span className="legend-code">{code}</span>
                  <span className="legend-meaning">{meaning}</span>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      <p className="safety-footer">
        Line numbers are decoded on the Tag Details screen and the equipment card.
      </p>
    </BottomSheet>
  )
}
