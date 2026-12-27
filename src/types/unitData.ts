/**
 * TypeScript mirror of the swappable `public/unit-data/` JSON contract.
 *
 * Optional "v2" fields (verificationStatus, parentTag, quickChecks, typicalRefs,
 * section) are declared optional and treated as absent-safe: the Phase 1A
 * synthetic pack does not ship them yet.
 */

export type TagStatus = 'active' | 'inactive' | 'dismantled'
export type EquipmentType = 'equipment' | 'instrument' | 'valve' | 'interlock'
export type FailAction = 'FO' | 'FC' | 'FL'
export type SheetType = 'pid' | 'plot'
export type VerificationStatus = 'source-unverified' | 'field-verified' | 'modified-in-field'

/** Normalized [0.0–1.0] top-left-origin position of a tag on a sheet. */
export interface SheetRef {
  sheetId: string
  x: number
  y: number
}

export interface OffPageLink {
  direction: 'from' | 'to'
  label: string
  sheetId: string
  x: number
  y: number
}

export interface NormalRange {
  value: number | null
  min: number | null
  max: number | null
  unit: string | null
}

export type AlarmValue = number | 'HOLD' | null

export interface AlarmLimits {
  LL: AlarmValue
  L: AlarmValue
  H: AlarmValue
  HH: AlarmValue
}

export interface TagLocation {
  area: string
  elevation: string
  access: string
  /** Null for tags with no 3D mesh (e.g. dismantled equipment) — absent-safe. */
  meshName: string | null
  /** Null when the tag has no 3D coordinates — absent-safe. */
  coords3d: [number, number, number] | null
}

export interface TagIsolation {
  upstream: string | null
  downstream: string | null
  bypass: string | null
  drain: string | null
  vent: string | null
}

export interface TagRecord {
  tag: string
  altTags: string[]
  description: string
  equipmentType: EquipmentType
  subtype: string
  status: TagStatus
  loop: string | null
  keywords: string[]
  service: string | null
  lineNumber: string | null
  hazards: string[]
  normalRange: NormalRange | null
  alarms: AlarmLimits
  interlocks: string[]
  failAction: FailAction | null
  location: TagLocation | null
  sheets: SheetRef[]
  offPageLinks: OffPageLink[]
  isolation: TagIsolation | null
  sourceRev: string
  fieldNotes: string | null

  /* ---- Optional v2 fields — absent-safe ---- */
  verificationStatus?: VerificationStatus
  parentTag?: string | null
  quickChecks?: string[]
  typicalRefs?: string[]
  section?: string | null
}

export interface Sheet {
  id: string
  title: string
  type: SheetType
  file: string
  width: number
  height: number
  /** Optional v2 grouping label; absent-safe (falls back to sheet type). */
  section?: string
}

export interface Model3dRef {
  file: string
  status: string
}

export interface Manifest {
  unitName: string
  unitCode: string
  sourceRev: string
  updatedAt: string
  coordinateSystem: {
    pid2d: string
    model3d: string
  }
  units: Record<string, string>
  sheets: Sheet[]
  model3d: Model3dRef | null
}

export interface Interlock {
  id: string
  trigger: string
  voting: string
  actions: string[]
  sourceSheet: string
}

export interface Legend {
  fluids: Record<string, string>
  insulation: Record<string, string>
  isaPrefixes: Record<string, string>
}

/** Bottom navigation tabs. */
export type TabId = 'pid' | 'three-d' | 'plot' | 'assets'

export type ThemeMode = 'night' | 'day'
