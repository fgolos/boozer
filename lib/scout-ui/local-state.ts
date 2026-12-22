'use client'

import { createStoredValue } from './storage'
import { DEFAULT_PREFS, parseKeywords, parsePrefs, parseRecent, type ExcludedKeyword, type RecentSearch } from './preferences'

// Namespaced per Boozer; standalone Scout keeps its own `boozer-scout:*` keys on its own origin.
export const recentSearches = createStoredValue<RecentSearch[]>('boozer:scout:recent', [], parseRecent)
export const searchPrefs = createStoredValue('boozer:scout:prefs', DEFAULT_PREFS, parsePrefs)
export const excludedKeywords = createStoredValue<ExcludedKeyword[]>('boozer:scout:excluded-keywords', [], parseKeywords)
