import { LoaderCircle, RefreshCw, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AssetsDirectory } from './components/assets/AssetsDirectory'
import { EmptyState } from './components/common/EmptyState'
import { SearchDrawer } from './components/search/SearchDrawer'
import { SheetChooserSheet } from './components/search/SheetChooserSheet'
import { AppShell } from './components/shell/AppShell'
import { BottomNav } from './components/shell/BottomNav'
import { TopBar } from './components/shell/TopBar'
import { InterlockModal } from './components/tags/InterlockModal'
import { TagCardSheet } from './components/tags/TagCardSheet'
import { TagDetailsScreen } from './components/tags/TagDetailsScreen'
import { ThreeDPlaceholder } from './components/tabs/ThreeDPlaceholder'
import { DrawingTab } from './components/viewer/DrawingTab'
import { LegendSheet } from './components/viewer/LegendSheet'
import { SettingsStubSheet } from './components/viewer/SettingsStubSheet'
import { SheetPickerSheet } from './components/viewer/SheetPickerSheet'
import { UnitDataProvider, useUnitData } from './data/UnitDataContext'
import { categoryCounts, type AssetCategoryFilter } from './lib/catalog'
import { interlockById } from './lib/interlocks'
import { buildSearchIndex } from './lib/search'
import { sheetById, sheetTabFor, sheetsOfType } from './lib/sheets'
import { findTag, primarySheetEntry, tagSheetRef } from './lib/tags'
import { ThemeProvider } from './theme/ThemeContext'
import type { Sheet, SheetType, TabId, TagRecord } from './types/unitData'
import type { FocusRequest } from './types/ui'
import { useOverlayStack, type Layer } from './ui/useOverlayStack'

const NO_TAGS: TagRecord[] = []
const NO_SHEETS: Sheet[] = []

function Shell() {
  const { state, reload } = useUnitData()
  const [activeTab, setActiveTab] = useState<TabId>('pid')
  const [sheetByType, setSheetByType] = useState<Record<SheetType, string | null>>({
    pid: null,
    plot: null,
  })
  const [includeInactivePins, setIncludeInactivePins] = useState(false)
  const [selectedTagOverride, setSelectedTagOverride] = useState<string | null>(null)
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchCategory, setSearchCategory] = useState<AssetCategoryFilter>('all')
  const [searchIncludeInactive, setSearchIncludeInactive] = useState(false)

  const stack = useOverlayStack()
  const focusNonceRef = useRef(0)

  const data = state.status === 'ready' ? state.data : null
  const tags = useMemo(() => data?.tags ?? NO_TAGS, [data])
  const searchIndex = useMemo(() => buildSearchIndex(tags), [tags])
  const searchCounts = useMemo(() => categoryCounts(tags), [tags])

  const activeDrawingType: SheetType | null =
    activeTab === 'pid' || activeTab === 'plot' ? activeTab : null

  const sheetsForTab = useMemo(() => {
    if (!data || !activeDrawingType) return NO_SHEETS
    return sheetsOfType(data.manifest.sheets, activeDrawingType)
  }, [data, activeDrawingType])

  const activeSheet = useMemo(() => {
    if (!activeDrawingType) return null
    const saved = sheetByType[activeDrawingType]
    const sheets = data ? sheetsOfType(data.manifest.sheets, activeDrawingType) : NO_SHEETS
    return sheets.find((sheet) => sheet.id === saved) ?? sheets[0] ?? null
  }, [data, activeDrawingType, sheetByType])

  // Highlighted pin: follows the topmost card/details/chooser, else the last jump target.
  const layerTag = useMemo(() => {
    for (let index = stack.layers.length - 1; index >= 0; index -= 1) {
      const layer = stack.layers[index]
      if (layer.kind === 'card' || layer.kind === 'details' || layer.kind === 'sheetChooser') {
        return layer.tag
      }
    }
    return null
  }, [stack.layers])
  const selectedTag = layerTag ?? selectedTagOverride

  const cardTag = useMemo(() => {
    for (let index = stack.layers.length - 1; index >= 0; index -= 1) {
      const layer = stack.layers[index]
      if (layer.kind === 'card') return layer.tag
    }
    return null
  }, [stack.layers])
  const cardTagRecord = cardTag ? findTag(tags, cardTag) : null

  const searchLayerOpen = useMemo(
    () => stack.layers.some((layer) => layer.kind === 'search'),
    [stack.layers],
  )
  const searchActive = stack.top?.kind === 'search'

  // Closing the search layer (X, Esc or Android Back) resets the query + filters,
  // and the TopBar blurs its input so the soft keyboard dismisses.
  useEffect(() => {
    if (searchLayerOpen) return
    setSearchQuery('')
    setSearchCategory('all')
    setSearchIncludeInactive(false)
  }, [searchLayerOpen])


  /* ---------- Navigation: jump + overlay layers ---------- */

  const jumpToSheet = useCallback(
    (
      sheetId: string,
      options: { x?: number | null; y?: number | null; tag?: string | null } = {},
    ) => {
      if (!data) return
      const sheet = sheetById(data.manifest.sheets, sheetId)
      if (!sheet) return
      const tab = sheetTabFor(sheet)
      setActiveTab(tab)
      setSheetByType((current) =>
        current[tab] === sheet.id ? current : { ...current, [tab]: sheet.id },
      )
      if (options.tag) setSelectedTagOverride(options.tag)
      const { x, y } = options
      if (typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)) {
        focusNonceRef.current += 1
        setFocusRequest({ sheetId: sheet.id, x, y, nonce: focusNonceRef.current })
      } else {
        // No coordinates (e.g. an off-page link without x/y): switch sheet only.
        setFocusRequest(null)
      }
    },
    [data],
  )

  const openSearch = useCallback(() => stack.push({ kind: 'search' }), [stack])

  const openCard = useCallback(
    (tagId: string) => {
      setSelectedTagOverride(tagId)
      stack.push({ kind: 'card', tag: tagId })
    },
    [stack],
  )

  const openDetails = useCallback(
    (tagId: string) => {
      setSelectedTagOverride(tagId)
      stack.push({ kind: 'details', tag: tagId })
    },
    [stack],
  )

  const openInterlock = useCallback((id: string) => stack.push({ kind: 'interlock', id }), [stack])

  const openSheetChooser = useCallback(
    (tagId: string) => stack.push({ kind: 'sheetChooser', tag: tagId }),
    [stack],
  )

  /** Close every layer, then run the jump once the history traversal has settled. */
  const jumpAndDismiss = useCallback(
    (
      sheetId: string,
      coords: { x?: number | null; y?: number | null } | undefined,
      tagId: string | null,
    ) => {
      stack.dismissAll(() => {
        jumpToSheet(sheetId, { x: coords?.x, y: coords?.y, tag: tagId })
      })
    },
    [stack, jumpToSheet],
  )

  const pickSearchResult = useCallback(
    (tag: TagRecord) => {
      if (!data) return
      const entry = primarySheetEntry(tag, data.manifest)
      if (!entry) {
        // No pinned sheet (e.g. P-009A): just show the card, never a dead jump.
        stack.dismissAll(() => openCard(tag.tag))
        return
      }
      stack.dismissAll(() => {
        jumpToSheet(entry.sheet.id, { x: entry.ref.x, y: entry.ref.y, tag: tag.tag })
        openCard(tag.tag)
      })
    },
    [data, stack, jumpToSheet, openCard],
  )

  const pickSheetForTag = useCallback(
    (tag: TagRecord, sheetId: string) => {
      const ref = tagSheetRef(tag, sheetId)
      stack.dismissAll(() => {
        jumpToSheet(sheetId, { x: ref?.x, y: ref?.y, tag: tag.tag })
        openCard(tag.tag)
      })
    },
    [stack, jumpToSheet, openCard],
  )

  const jumpFromCard = useCallback(
    (tagId: string, sheetId: string) => {
      const tag = findTag(tags, tagId)
      const ref = tag ? tagSheetRef(tag, sheetId) : null
      jumpToSheet(sheetId, { x: ref?.x, y: ref?.y, tag: tagId })
    },
    [tags, jumpToSheet],
  )

  const jumpFromDetails = useCallback(
    (tagId: string, sheetId: string, coords?: { x?: number | null; y?: number | null }) => {
      jumpAndDismiss(sheetId, coords, tagId)
    },
    [jumpAndDismiss],
  )

  const handlePinClick = useCallback((tagId: string) => openCard(tagId), [openCard])

  const handleMapBackgroundClick = useCallback(() => {
    if (stack.top?.kind === 'card') stack.closeTop()
  }, [stack])

  // The viewer reports the applied nonce so a later remount (ASSETS / 3D tab)
  // can never re-jump to an old pin.
  const handleFocusApplied = useCallback((nonce: number) => {
    setFocusRequest((current) => (current && current.nonce === nonce ? null : current))
  }, [])

  const selectSheet = useCallback(
    (sheetId: string) => {
      if (!activeDrawingType) return
      setSheetByType((current) => ({ ...current, [activeDrawingType]: sheetId }))
      if (stack.top?.kind === 'picker') stack.closeTop()
    },
    [activeDrawingType, stack],
  )

  const handleTabChange = useCallback(
    (tab: TabId) => {
      stack.dismissAll(() => setActiveTab(tab))
    },
    [stack],
  )

  // Esc closes the topmost layer only (Android Back goes through popstate).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (stack.layers.length === 0) return
      event.preventDefault()
      stack.closeTop()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [stack])

  const renderLayer = (layer: Layer, index: number) => {
    const zIndex = 1000 + index * 10
    const topLayer = index === stack.layers.length - 1

    switch (layer.kind) {
      case 'card':
        // Rendered inside .app-main (docked above the bottom nav), never here.
        return null

      case 'search':
        if (!data) return null
        return (
          <SearchDrawer
            key={`layer-${index}-search`}
            open
            query={searchQuery}
            index={searchIndex}
            manifest={data.manifest}
            category={searchCategory}
            onCategoryChange={setSearchCategory}
            includeInactive={searchIncludeInactive}
            onIncludeInactiveChange={setSearchIncludeInactive}
            counts={searchCounts}
            onPick={pickSearchResult}
            onChooseSheets={(tag) => openSheetChooser(tag.tag)}
            onClose={stack.closeTop}
            zIndex={zIndex}
            topLayer={topLayer}
          />
        )

      case 'details': {
        const tag = findTag(tags, layer.tag)
        if (!tag || !data) return null
        return (
          <TagDetailsScreen
            key={`layer-${index}-details-${layer.tag}`}
            tag={tag}
            manifest={data.manifest}
            interlocks={data.interlocks}
            legend={data.legend}
            zIndex={zIndex}
            onClose={stack.closeTop}
            onOpenInterlock={openInterlock}
            onJumpSheet={(sheetId, coords) => jumpFromDetails(tag.tag, sheetId, coords)}
          />
        )
      }

      case 'interlock': {
        const interlock = data ? interlockById(data.interlocks, layer.id) : null
        return (
          <InterlockModal
            key={`layer-${index}-interlock-${layer.id}`}
            open
            id={layer.id}
            interlock={interlock}
            manifest={data?.manifest ?? null}
            onOpenSheet={(sheetId) => {
              const tag = findTag(tags, layer.id)
              const ref = tag ? tagSheetRef(tag, sheetId) : null
              jumpAndDismiss(sheetId, { x: ref?.x, y: ref?.y }, tag?.tag ?? null)
            }}
            onClose={stack.closeTop}
            zIndex={zIndex}
            topLayer={topLayer}
          />
        )
      }

      case 'sheetChooser': {
        const tag = findTag(tags, layer.tag)
        if (!tag || !data) return null
        return (
          <SheetChooserSheet
            key={`layer-${index}-chooser-${layer.tag}`}
            open
            tag={tag}
            manifest={data.manifest}
            activeSheetId={activeSheet?.id ?? null}
            onSelect={(sheetId) => pickSheetForTag(tag, sheetId)}
            onClose={stack.closeTop}
            zIndex={zIndex}
            topLayer={topLayer}
          />
        )
      }

      case 'legend':
        return (
          <LegendSheet
            key={`layer-${index}-legend`}
            open
            legend={data?.legend ?? null}
            onClose={stack.closeTop}
            zIndex={zIndex}
            topLayer={topLayer}
          />
        )

      case 'picker':
        if (!data || !activeDrawingType) return null
        return (
          <SheetPickerSheet
            key={`layer-${index}-picker`}
            open
            sheets={sheetsForTab}
            activeSheetId={activeSheet?.id ?? null}
            onSelect={selectSheet}
            onClose={stack.closeTop}
            zIndex={zIndex}
            topLayer={topLayer}
          />
        )

      case 'settings':
        return (
          <SettingsStubSheet
            key={`layer-${index}-settings`}
            open
            sourceRev={data?.manifest.sourceRev ?? null}
            onClose={stack.closeTop}
            zIndex={zIndex}
            topLayer={topLayer}
          />
        )
    }
  }

  return (
    <AppShell topLayer={searchActive ? 'search' : null}>
      <TopBar
        onOpenLegend={() => stack.push({ kind: 'legend' })}
        onOpenSettings={() => stack.push({ kind: 'settings' })}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        onOpenSearch={openSearch}
        searchActive={searchActive}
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
            selectedTag={selectedTag}
            cardOpen={Boolean(cardTagRecord)}
            includeInactive={includeInactivePins}
            focusRequest={focusRequest}
            onToggleInactive={() => setIncludeInactivePins((value) => !value)}
            onOpenPicker={() => stack.push({ kind: 'picker' })}
            onPinClick={handlePinClick}
            onBackgroundClick={handleMapBackgroundClick}
            onFocusApplied={handleFocusApplied}
          />
        ) : null}

        {state.status === 'ready' && activeTab === 'three-d' ? (
          <ThreeDPlaceholder model3d={state.data.manifest.model3d} />
        ) : null}

        {state.status === 'ready' && activeTab === 'assets' ? (
          <AssetsDirectory
            tags={state.data.tags}
            index={searchIndex}
            onOpenTag={openDetails}
          />
        ) : null}

        {/* Compact card docks inside .app-main, so it can never cover BottomNav. */}
        {cardTagRecord && data ? (
          <TagCardSheet
            tag={cardTagRecord}
            manifest={data.manifest}
            activeSheetId={activeSheet?.id ?? null}
            zIndex={800}
            onClose={stack.closeTop}
            onOpenDetails={() => openDetails(cardTagRecord.tag)}
            onJumpSheet={(sheetId) => jumpFromCard(cardTagRecord.tag, sheetId)}
          />
        ) : null}
      </main>

      <BottomNav activeTab={activeTab} onChange={handleTabChange} />

      {stack.layers.map((layer, index) => renderLayer(layer, index))}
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
