import { useEffect, useState } from 'react'
import { useSheetQueueStore, type SheetStatus, type UploadedSheet } from '../../store/useSheetQueueStore'
import { useTranslation } from '../../i18n'

export function SheetQueueList() {
  const { t, locale: language } = useTranslation()
  const {
    sheets,
    isLoading,
    error,
    uploadSuccessMessage,
    clearMessages,
    fetchSheets,
    updateSheetStatus,
    deleteSheet,
    downloadSheet,
  } = useSheetQueueStore()

  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'new' | 'processing' | 'archived'>('all')

  useEffect(() => {
    if (sheets.length === 0) {
      void fetchSheets()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const filteredSheets = sheets.filter((s) => {
    if (filter === 'all') return true
    return s.status === filter
  })

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  const formatDate = (ms: number): string => {
    try {
      const d = new Date(ms)
      return d.toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch {
      return ''
    }
  }

  const handleDelete = async (id: string) => {
    setDeletingId(id)
    await deleteSheet(id)
    setDeletingId(null)
  }

  const renderStatusBadge = (sheet: UploadedSheet) => {
    const statusConfig: Record<SheetStatus, { label: string; bg: string; text: string; border: string }> = {
      new: {
        label: t('sheets.statusNew'),
        bg: 'bg-primary/15',
        text: 'text-primary',
        border: 'border-primary/40',
      },
      processing: {
        label: t('sheets.statusProcessing'),
        bg: 'bg-secondary/15',
        text: 'text-secondary',
        border: 'border-secondary/40',
      },
      archived: {
        label: t('sheets.statusArchived'),
        bg: 'bg-white/5',
        text: 'text-tertiary',
        border: 'border-white/10',
      },
    }

    const current = statusConfig[sheet.status] || statusConfig.new

    return (
      <div className="flex items-center gap-1.5">
        <span
          className={`font-label text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full border font-bold ${current.bg} ${current.text} ${current.border}`}
        >
          {current.label}
        </span>
        <select
          value={sheet.status}
          onChange={(e) => void updateSheetStatus(sheet.id, e.target.value as SheetStatus)}
          aria-label={t('sheets.changeStatusAria', { name: sheet.characterName })}
          className="bg-surface-container-high/80 text-[10px] font-label text-tertiary rounded-lg border border-white/10 py-0.5 px-1 focus:outline-none focus:border-primary/50 cursor-pointer"
        >
          <option value="new">{t('sheets.statusNew')}</option>
          <option value="processing">{t('sheets.statusProcessing')}</option>
          <option value="archived">{t('sheets.statusArchived')}</option>
        </select>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {uploadSuccessMessage && (
        <div className="p-3 rounded-xl bg-primary/10 border border-primary/30 flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2">
            <span aria-hidden="true" className="material-symbols-outlined text-primary text-sm flex-shrink-0 mt-0.5">
              check_circle
            </span>
            <p className="font-label text-xs text-primary leading-relaxed">{uploadSuccessMessage}</p>
          </div>
          <button
            type="button"
            onClick={clearMessages}
            aria-label={t('sheets.closeMsg')}
            className="text-primary/70 hover:text-primary transition-colors cursor-pointer"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-sm">close</span>
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-error/10 border border-error/30 flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2">
            <span aria-hidden="true" className="material-symbols-outlined text-error text-sm flex-shrink-0 mt-0.5">
              error
            </span>
            <p className="font-label text-xs text-error leading-relaxed">{error}</p>
          </div>
          <button
            type="button"
            onClick={clearMessages}
            aria-label={t('sheets.closeErr')}
            className="text-error/70 hover:text-error transition-colors cursor-pointer"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-sm">close</span>
          </button>
        </div>
      )}

      {/* Header controls: Refresh and Filter */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/5">
        <div className="flex items-center gap-1 overflow-x-auto">
          {(['all', 'new', 'processing', 'archived'] as const).map((key) => {
            const count =
              key === 'all'
                ? sheets.length
                : sheets.filter((s) => s.status === key).length
            const labelMap: Record<string, string> = {
              all: t('sheets.all'),
              new: t('sheets.new'),
              processing: t('sheets.processing'),
              archived: t('sheets.archived'),
            }
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-2 py-1 font-label text-[10px] uppercase tracking-wider rounded-lg transition-colors cursor-pointer ${
                  filter === key
                    ? 'bg-primary/20 text-primary border border-primary/40 font-bold'
                    : 'text-tertiary hover:text-white bg-surface-container-high/40 border border-white/5'
                }`}
              >
                {labelMap[key]} ({count})
              </button>
            )
          })}
        </div>

        <button
          type="button"
          onClick={() => void fetchSheets()}
          disabled={isLoading}
          title={t('sheets.refreshList')}
          aria-label={t('sheets.refreshList')}
          className="text-tertiary hover:text-primary transition-colors p-1.5 rounded-lg hover:bg-white/5 flex-shrink-0 cursor-pointer"
        >
          <span aria-hidden="true"
            className={`material-symbols-outlined text-base ${
              isLoading ? 'animate-spin text-primary' : ''
            }`}
          >
            refresh
          </span>
        </button>
      </div>

      {/* List */}
      {isLoading && sheets.length === 0 ? (
        <div className="py-8 text-center">
          <div className="inline-block w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin mb-2" />
          <p className="font-label text-xs text-tertiary/70">{t('sheets.loadingArchive')}</p>
        </div>
      ) : filteredSheets.length === 0 ? (
        <div className="py-8 text-center px-4 rounded-xl border border-white/5 bg-surface-container-high/20">
          <span aria-hidden="true" className="material-symbols-outlined text-3xl text-tertiary/40 mb-1">
            inventory_2
          </span>
          <p className="font-label text-xs text-tertiary/70">
            {filter === 'all'
              ? t('sheets.noSheets')
              : t('sheets.noSheetsStatus', { status: filter })}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSheets.map((sheet) => (
            <div
              key={sheet.id}
              className={`p-3.5 rounded-xl border transition ${
                sheet.status === 'new'
                  ? 'bg-surface-container-high/80 border-primary/30 shadow-[0_0_15px_rgba(0,240,255,0.06)]'
                  : 'bg-surface-container-high/40 border-white/5'
              }`}
            >
              {/* Header row: Character & Status */}
              <div className="flex items-start justify-between gap-2 mb-2">
                <div>
                  <h4 className="font-headline text-sm font-bold text-white tracking-wide">
                    {sheet.characterName}
                  </h4>
                  <div className="flex items-center gap-1.5 font-label text-[10px] text-tertiary mt-0.5">
                    {sheet.playerName ? (
                      <>
                        <span>{t('sheets.byPlayer', { name: sheet.playerName })}</span>
                        <span>•</span>
                      </>
                    ) : null}
                    <span>{formatDate(sheet.createdAt)}</span>
                  </div>
                </div>
                {renderStatusBadge(sheet)}
              </div>

              {/* Notes */}
              {sheet.notes && (
                <div className="mb-2.5 px-2.5 py-1.5 rounded-lg bg-surface/60 border border-white/5 font-label text-[11px] text-tertiary leading-relaxed italic">
                  "{sheet.notes}"
                </div>
              )}

              {/* File details & Actions */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5">
                <div className="flex items-center gap-1.5 min-w-0 font-label text-[10px] text-tertiary/70">
                  <span aria-hidden="true" className="material-symbols-outlined text-xs text-primary flex-shrink-0">
                    description
                  </span>
                  <span className="truncate max-w-[140px]" title={sheet.fileName}>
                    {sheet.fileName}
                  </span>
                  <span>({formatFileSize(sheet.fileSize)})</span>
                </div>

                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => downloadSheet(sheet.id, sheet.fileName)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 font-label text-[10px] uppercase tracking-wider font-bold transition-colors cursor-pointer"
                    title={t('sheets.downloadPdf')}
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-xs">download</span>
                    <span>PDF</span>
                  </button>

                  <button
                    type="button"
                    disabled={deletingId === sheet.id}
                    onClick={() => void handleDelete(sheet.id)}
                    className="p-1 rounded-lg text-tertiary hover:text-error hover:bg-error/10 transition-colors cursor-pointer"
                    title={t('sheets.deleteSheetTitle')}
                    aria-label={t('sheets.deleteSheetAria', { name: sheet.characterName })}
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-sm">
                      {deletingId === sheet.id ? 'sync' : 'delete'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
