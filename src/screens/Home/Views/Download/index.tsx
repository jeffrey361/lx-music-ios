import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { FlatList, TouchableOpacity, View } from 'react-native'
import Text from '@/components/common/Text'
import { Icon } from '@/components/common/Icon'
import Dialog, { type DialogType } from '@/components/common/Dialog'
import { useTheme } from '@/store/theme/hook'
import { useI18n } from '@/lang'
import { useDownloadList } from '@/store/download/hook'
import { usePlayerMusicInfo } from '@/store/player/hook'
import { useSettingValue } from '@/store/setting/hook'
import {
  clearCompletedDownloadTasks,
  getDisplayDownloadPath,
  pauseAllDownloadTasks,
  pauseDownloadTasks,
  removeDownloadTasks,
  startAllDownloadTasks,
  startDownloadTasks,
} from '@/core/download'
import { playListById } from '@/core/player/player'
import { LIST_IDS } from '@/config/constant'
import { confirmDialog, createStyle } from '@/utils/tools'
import { sizeFormate } from '@/utils/common'
import { BorderWidths } from '@/theme'

type FilterTab = 'all' | 'running' | 'completed' | 'error'

const qualityTagText = (q: LX.Quality) => {
  switch (q) {
    case 'flac24bit': return 'Hi-Res'
    case 'flac': return 'FLAC'
    case '320k': return '320k'
    default: return '128k'
  }
}

interface DownloadRowProps {
  item: LX.Download.ListItem
  index: number
  isPlaying: boolean
  onPlay: (item: LX.Download.ListItem) => void
  onToggleRun: (item: LX.Download.ListItem) => void
  onRequestRemove: (item: LX.Download.ListItem) => void
}

const DownloadRow = memo(({ item, index, isPlaying, onPlay, onToggleRun, onRequestRemove }: DownloadRowProps) => {
  const theme = useTheme()
  const musicInfo = item.metadata.musicInfo
  const isRunning = item.status == 'run' || item.status == 'waiting'
  const isError = item.status == 'error'
  const progressPercent = Math.max(0, Math.min(100, item.progress || 0))
  const progressWidth: `${number}%` = `${progressPercent}%`

  const subtitle = useMemo(() => {
    const parts: string[] = []
    if (musicInfo.singer) parts.push(musicInfo.singer)
    if (musicInfo.meta.albumName) parts.push(musicInfo.meta.albumName)
    if (item.isComplate && item.total > 0) parts.push(sizeFormate(item.total))
    return parts.join(' · ')
  }, [musicInfo.singer, musicInfo.meta.albumName, item.isComplate, item.total])

  const statusColor = isError
    ? '#e74c3c'
    : item.isComplate
      ? theme['c-primary-font']
      : theme['c-font-label']

  return (
    <TouchableOpacity
      activeOpacity={item.isComplate ? 0.7 : 1}
      onPress={() => { if (item.isComplate) onPlay(item) }}
      style={{
        ...styles.row,
        borderBottomColor: theme['c-list-header-border-bottom'],
        backgroundColor: isPlaying ? theme['c-primary-background-hover'] : 'transparent',
      }}
    >
      <View style={styles.indexBox}>
        <Text size={13} color={isPlaying ? theme['c-primary-font'] : theme['c-350']}>
          {index + 1}
        </Text>
      </View>

      <View style={styles.mainInfo}>
        <View style={styles.titleLine}>
          <Text
            size={15}
            numberOfLines={1}
            style={styles.songName}
            color={isPlaying ? theme['c-primary-font'] : theme['c-font']}
          >
            {musicInfo.name}
          </Text>
          <View style={{ ...styles.badge, backgroundColor: theme['c-badge-primary'] }}>
            <Text size={10} color={theme['c-primary-light-1000']}>{qualityTagText(item.metadata.quality)}</Text>
          </View>
        </View>

        <View style={styles.subLine}>
          <Text size={12} color={theme['c-font-label']} numberOfLines={1} style={styles.subText}>
            {subtitle}
          </Text>
          <Text size={12} color={statusColor} numberOfLines={1} style={styles.statusText}>
            {item.statusText}
          </Text>
        </View>

        {!item.isComplate ? (
          <View style={{ ...styles.progressTrack, backgroundColor: theme['c-primary-background-hover'] }}>
            <View
              style={{
                ...styles.progressFill,
                width: progressWidth,
                backgroundColor: isError ? '#e74c3c' : theme['c-primary'],
              }}
            />
          </View>
        ) : null}
      </View>

      <View style={styles.actions}>
        {item.isComplate ? (
          <TouchableOpacity
            activeOpacity={0.7}
            style={{ ...styles.actionBtn, backgroundColor: theme['c-button-background'] }}
            onPress={() => { onPlay(item) }}
          >
            <Icon name="play" size={14} color={theme['c-button-font']} />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            activeOpacity={0.7}
            style={{ ...styles.actionBtn, backgroundColor: theme['c-button-background'] }}
            onPress={() => { onToggleRun(item) }}
          >
            <Icon name={isRunning ? 'pause' : 'play'} size={14} color={theme['c-button-font']} />
          </TouchableOpacity>
        )}

        <TouchableOpacity
          activeOpacity={0.7}
          style={{ ...styles.actionBtn, backgroundColor: theme['c-button-background'] }}
          onPress={() => { onRequestRemove(item) }}
        >
          <Icon name="remove" size={14} color={theme['c-font-label']} />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  )
})

export default memo(() => {
  const t = useI18n()
  const theme = useTheme()
  const list = useDownloadList()
  const playerMusicInfo = usePlayerMusicInfo()
  const customSavePath = useSettingValue('download.savePath')
  const [activeTab, setActiveTab] = useState<FilterTab>('all')
  const [pendingRemove, setPendingRemove] = useState<LX.Download.ListItem | null>(null)
  const removeDialogRef = useRef<DialogType>(null)

  const savePathDisplay = getDisplayDownloadPath(customSavePath)

  const counts = useMemo(() => {
    let running = 0
    let completed = 0
    let error = 0
    for (const item of list) {
      if (item.isComplate) completed++
      else if (item.status == 'error') error++
      else running++
    }
    return { all: list.length, running, completed, error }
  }, [list])

  const filteredList = useMemo(() => {
    switch (activeTab) {
      case 'running':
        return list.filter(item => !item.isComplate && item.status != 'error')
      case 'completed':
        return list.filter(item => item.isComplate)
      case 'error':
        return list.filter(item => !item.isComplate && item.status == 'error')
      case 'all':
      default:
        return list
    }
  }, [list, activeTab])

  const handlePlay = useCallback((item: LX.Download.ListItem) => {
    void playListById(LIST_IDS.DOWNLOAD, item.id)
  }, [])

  const handleToggleRun = useCallback((item: LX.Download.ListItem) => {
    if (item.status == 'run' || item.status == 'waiting') {
      pauseDownloadTasks([item.id])
    } else {
      startDownloadTasks([item.id])
    }
  }, [])

  const handleRequestRemove = useCallback((item: LX.Download.ListItem) => {
    setPendingRemove(item)
    requestAnimationFrame(() => {
      removeDialogRef.current?.setVisible(true)
    })
  }, [])

  const handleConfirmRemove = useCallback((removeFile: boolean) => {
    if (!pendingRemove) return
    void removeDownloadTasks([pendingRemove.id], removeFile)
    removeDialogRef.current?.setVisible(false)
    setPendingRemove(null)
  }, [pendingRemove])

  const handleClearCompleted = useCallback(() => {
    if (!counts.completed) return
    void confirmDialog({
      message: t('download_clear_completed_confirm'),
      confirmButtonText: t('confirm_button_text'),
      cancelButtonText: t('cancel_button_text_2'),
    }).then(confirmed => {
      if (!confirmed) return
      clearCompletedDownloadTasks()
    })
  }, [counts.completed, t])

  const tabs: Array<{ id: FilterTab, label: string, count: number }> = [
    { id: 'all', label: t('download_filter_all'), count: counts.all },
    { id: 'running', label: t('download_filter_running'), count: counts.running },
    { id: 'completed', label: t('download_filter_completed'), count: counts.completed },
    { id: 'error', label: t('download_filter_error'), count: counts.error },
  ]

  const renderItem = useCallback(({ item, index }: { item: LX.Download.ListItem, index: number }) => (
    <DownloadRow
      item={item}
      index={index}
      isPlaying={playerMusicInfo.id == item.id}
      onPlay={handlePlay}
      onToggleRun={handleToggleRun}
      onRequestRemove={handleRequestRemove}
    />
  ), [playerMusicInfo.id, handlePlay, handleToggleRun, handleRequestRemove])

  const keyExtractor = useCallback((item: LX.Download.ListItem) => item.id, [])

  return (
    <View style={styles.container}>
      <View style={{ ...styles.header, borderBottomColor: theme['c-border-background'] }}>
        <View style={styles.tabs}>
          {tabs.map(tab => {
            const active = activeTab == tab.id
            return (
              <TouchableOpacity
                key={tab.id}
                activeOpacity={0.7}
                onPress={() => { setActiveTab(tab.id) }}
                style={{
                  ...styles.tabBtn,
                  backgroundColor: active ? theme['c-primary'] : theme['c-button-background'],
                }}
              >
                <Text
                  size={13}
                  color={active ? '#ffffff' : theme['c-button-font']}
                  numberOfLines={1}
                >
                  {tab.label} ({tab.count})
                </Text>
              </TouchableOpacity>
            )
          })}
        </View>

        <View style={styles.toolbar}>
          <TouchableOpacity
            activeOpacity={0.7}
            style={{ ...styles.toolBtn, backgroundColor: theme['c-button-background'] }}
            onPress={startAllDownloadTasks}
          >
            <Icon name="play" size={13} color={theme['c-button-font']} />
            <Text size={12} color={theme['c-button-font']}>{t('download_btn_start_all')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.7}
            style={{ ...styles.toolBtn, backgroundColor: theme['c-button-background'] }}
            onPress={pauseAllDownloadTasks}
          >
            <Icon name="pause" size={13} color={theme['c-button-font']} />
            <Text size={12} color={theme['c-button-font']}>{t('download_btn_pause_all')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.7}
            style={{ ...styles.toolBtn, backgroundColor: theme['c-button-background'] }}
            onPress={handleClearCompleted}
          >
            <Icon name="eraser" size={13} color={theme['c-button-font']} />
            <Text size={12} color={theme['c-button-font']}>{t('download_btn_clear_completed')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={{ ...styles.pathBar, borderBottomColor: theme['c-border-background'] }}>
        <Icon name="sd-card" size={12} color={theme['c-font-label']} />
        <Text size={11} color={theme['c-font-label']} numberOfLines={1} style={styles.pathText}>
          {t('download_save_path_label', { path: savePathDisplay })}
        </Text>
      </View>

      {filteredList.length ? (
        <FlatList
          style={styles.list}
          data={filteredList}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          initialNumToRender={15}
          maxToRenderPerBatch={10}
          windowSize={7}
        />
      ) : (
        <View style={styles.emptyBox}>
          <Icon name="download-2" size={42} color={theme['c-350']} />
          <Text size={14} color={theme['c-font-label']} style={styles.emptyText}>
            {t('download_empty')}
          </Text>
        </View>
      )}

      <Dialog
        ref={removeDialogRef}
        title={pendingRemove ? t('download_remove_confirm_title', { name: pendingRemove.metadata.musicInfo.name }) : ''}
      >
        <View style={styles.removeDialogContent}>
          <TouchableOpacity
            activeOpacity={0.7}
            style={{ ...styles.removeOptionBtn, backgroundColor: theme['c-button-background'] }}
            onPress={() => { handleConfirmRemove(false) }}
          >
            <Text size={14} color={theme['c-button-font']}>{t('download_remove_record_only')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.7}
            style={{ ...styles.removeOptionBtn, backgroundColor: '#e74c3c' }}
            onPress={() => { handleConfirmRemove(true) }}
          >
            <Text size={14} color="#ffffff">{t('download_remove_with_file')}</Text>
          </TouchableOpacity>
        </View>
      </Dialog>
    </View>
  )
})

const styles = createStyle({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 10,
    borderBottomWidth: BorderWidths.normal,
  },
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tabBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  pathBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderBottomWidth: BorderWidths.normal,
  },
  pathText: {
    flex: 1,
  },
  list: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderBottomWidth: BorderWidths.normal,
    gap: 10,
  },
  indexBox: {
    width: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainInfo: {
    flex: 1,
    gap: 4,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  songName: {
    flexShrink: 1,
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  subLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  subText: {
    flex: 1,
  },
  statusText: {
    flexShrink: 0,
  },
  progressTrack: {
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 2,
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 32,
  },
  emptyText: {
    textAlign: 'center',
    lineHeight: 22,
  },
  removeDialogContent: {
    padding: 16,
    gap: 10,
  },
  removeOptionBtn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
})
