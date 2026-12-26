import { LoaderCircle, RefreshCw, TriangleAlert } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { EmptyState } from './components/common/EmptyState'
import { AppShell } from './components/shell/AppShell'
import { BottomNav } from './components/shell/BottomNav'
import { TopBar } from './components/shell/TopBar'
import { AssetsPlaceholder } from './components/tabs/AssetsPlaceholder'
import { ThreeDPlaceholder } from './components/tabs/ThreeDPlaceholder'
import { DrawingTab } from './components/viewer/DrawingTab'
import { LegendSheet } from './components/viewer/LegendSheet'
import { SettingsStubSheet } from './components/viewer/SettingsStubSheet'
import { SheetPickerSheet } from './components/viewer/SheetPickerSheet'
import { UnitDataProvider, useUnitData } from './data/UnitDataContext'
import { sheetsOfType } from './lib/sheets'
import { ThemeProvider } from './theme/ThemeContext'
import type { OverlayId, SheetType, TabId } from './types/unitData'

function Shell() {
  const { state, reload } = useUnitData()
  const [activeTab, setActiveTab] = useState<TabId>('pid')
  const [sheetByType, setSheetByType] = useState<Record<SheetType, string | null>>({
    pid: null,
    plot: null,
  })
  const [overlay, setOverlay] = useState<OverlayId>(null)

  const closeOverlay = useCallback(() => setOverlay(null), [])

  const data = state.status === 'ready' ? state.data : null
  const activeDrawingType: SheetType | null =
    activeTab === 'pid' || activeTab === 'plot' ? activeTab : null

  const sheetsForTab = useMemo(() => {
    if (!data || !activeDrawingType) return []
    return sheetsOfType(data.manifest.sheets, activeDrawingType)
  }, [data, activeDrawingType])

  const activeSheet = useMemo(() => {
    if (!activeDrawingType) return null
    const saved = sheetByType[activeDrawingType]
    const sheets = data ? sheetsOfType(data.manifest.sheets, activeDrawingType) : []
    return sheets.find((sheet) => sheet.id === saved) ?? sheets[0] ?? null
  }, [data, activeDrawingType, sheetByType])

  const selectSheet = useCallback(
    (sheetId: string) => {
      if (!activeDrawingType) return
      setSheetByType((current) => ({ ...current, [activeDrawingType]: sheetId }))
      setOverlay(null)
    },
    [activeDrawingType],
  )

  return (
    <AppShell>
      <TopBar
        onOpenLegend={() => setOverlay('legend')}
        onOpenSettings={() => setOverlay('settings')}
      />

      <main className="app-main">
        {state.status === 'loading' ? (
          <div className="tab-scroll">
            <EmptyState
              icon={LoaderCircle}
              title="Loading unit data…"
              body="Reading manifest, tags, interlocks and legend from unit-data/."
            />
          </div>
        ) : null}

        {state.status === 'error' ? (
          <div className="tab-scroll">
            <EmptyState
              icon={TriangleAlert}
              title="Unit data failed to load"
              body={state.error}
              meta={['source: unit-data/manifest.json, tags.json, interlocks.json, legend.json']}
              action={
                <button type="button" className="chip-button" onClick={reload}>
                  <RefreshCw size={16} aria-hidden="true" />
                  <span>Retry</span>
                </button>
              }
            />
          </div>
        ) : null}

        {/* One stable element for both P&ID and PLOT, so the Leaflet map and its
            single active image overlay survive tab switches between them. */}
        {state.status === 'ready' && activeDrawingType ? (
          <DrawingTab
            key="drawing-tab"
            type={activeDrawingType}
            sheet={activeSheet}
            tags={state.data.tags}
            onOpenPicker={() => setOverlay('picker')}
          />
        ) : null}

        {state.status === 'ready' && activeTab === 'three-d' ? (
          <ThreeDPlaceholder model3d={state.data.manifest.model3d} />
        ) : null}

        {state.status === 'ready' && activeTab === 'assets' ? (
          <AssetsPlaceholder tags={state.data.tags} />
        ) : null}
      </main>

      <BottomNav activeTab={activeTab} onChange={setActiveTab} />

      {data && activeDrawingType ? (
        <SheetPickerSheet
          open={overlay === 'picker'}
          sheets={sheetsForTab}
          activeSheetId={activeSheet?.id ?? null}
          onSelect={selectSheet}
          onClose={closeOverlay}
        />
      ) : null}

      <LegendSheet
        open={overlay === 'legend'}
        legend={data?.legend ?? null}
        onClose={closeOverlay}
      />
      <SettingsStubSheet
        open={overlay === 'settings'}
        sourceRev={data?.manifest.sourceRev ?? null}
        onClose={closeOverlay}
      />
    </AppShell>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <UnitDataProvider>
        <Shell />
      </UnitDataProvider>
    </ThemeProvider>
  )
}
