import { Platform } from 'react-native'
import downloadState from '@/store/download/state'
import downloadActions from '@/store/download/action'
import settingState from '@/store/setting/state'
import { getDownloadList } from '@/utils/data'
import { existsFile, unlink } from '@/utils/fs'
import { toast } from '@/utils/tools'
import {
  buildDownloadFileName,
  createTaskId,
  getDownloadFilePath,
  getDownloadSavePath,
  getQualityExt,
  joinPath,
  resolveQuality,
} from './utils'
import {
  cancelAllRunningTasks,
  cancelRunningTask,
  scheduleDownloadQueue,
} from './taskRunner'

export {
  DOWNLOAD_QUALITY_LIST,
  findDownloadedMusicPath,
  getAvailableQualities,
  getDefaultDownloadPath,
  getDisplayDownloadPath,
  getDownloadFilePath,
  getDownloadSavePath,
  resolveQuality,
  type QualityOption,
} from './utils'

export const initDownloadList = async() => {
  const saved = await getDownloadList()
  const restored = saved.map((item) => {
    if (item.isComplate) {
      return {
        ...item,
        status: 'completed' as const,
        progress: 100,
        speed: '',
      }
    }
    if (item.status == 'run' || item.status == 'waiting') {
      return {
        ...item,
        status: 'pause' as const,
        speed: '',
        statusText: global.i18n.t('download_status_pause'),
      }
    }
    return item
  })
  downloadActions.setList(restored, false)
}

const buildListItem = (musicInfo: LX.Music.MusicInfoOnline, quality: LX.Quality): LX.Download.ListItem => {
  const ext = getQualityExt(quality)
  const fileName = buildDownloadFileName(musicInfo, ext)
  const filePath = joinPath(getDownloadSavePath(), fileName)
  return {
    id: createTaskId(musicInfo, quality),
    isComplate: false,
    status: 'waiting',
    statusText: global.i18n.t('download_status_waiting'),
    downloaded: 0,
    total: 0,
    progress: 0,
    speed: '',
    metadata: {
      musicInfo,
      url: null,
      quality,
      ext,
      fileName,
      filePath,
    },
  }
}

export const createDownloadTask = (musicInfo: LX.Music.MusicInfoOnline, quality: LX.Quality) => {
  const id = createTaskId(musicInfo, quality)
  const existing = downloadState.list.find(item => item.id == id)
  if (existing) {
    if (existing.isComplate) {
      toast(global.i18n.t('download_tip_already_completed'))
      return false
    }
    if (existing.status == 'pause' || existing.status == 'error') {
      downloadActions.updateTask(id, {
        status: 'waiting',
        statusText: global.i18n.t('download_status_waiting'),
        speed: '',
      }, true)
      scheduleDownloadQueue()
      toast(global.i18n.t('download_tip_resumed'))
      return true
    }
    toast(global.i18n.t('download_tip_already_in_queue'))
    return false
  }

  const item = buildListItem(musicInfo, quality)
  downloadActions.addTasks([item], settingState.setting['list.addMusicLocationType'])
  scheduleDownloadQueue()
  toast(global.i18n.t('download_tip_added', { name: musicInfo.name }))
  return true
}

export const createDownloadTasks = (
  musicInfos: LX.Music.MusicInfo[],
  preferredQuality: LX.Quality | 'highest',
) => {
  const onlineList = musicInfos.filter((m): m is LX.Music.MusicInfoOnline => m.source != 'local')
  if (!onlineList.length) {
    toast(global.i18n.t('download_tip_no_online_music'))
    return 0
  }

  const existingIds = new Set(downloadState.list.map(item => item.id))
  const newItems: LX.Download.ListItem[] = []
  let resumedCount = 0

  for (const musicInfo of onlineList) {
    const quality = resolveQuality(musicInfo, preferredQuality)
    const id = createTaskId(musicInfo, quality)
    if (existingIds.has(id)) {
      const existing = downloadState.list.find(item => item.id == id)
      if (existing && !existing.isComplate && (existing.status == 'pause' || existing.status == 'error')) {
        downloadActions.updateTask(id, {
          status: 'waiting',
          statusText: global.i18n.t('download_status_waiting'),
          speed: '',
        })
        resumedCount++
      }
      continue
    }
    existingIds.add(id)
    newItems.push(buildListItem(musicInfo, quality))
  }

  if (newItems.length) {
    downloadActions.addTasks(newItems, settingState.setting['list.addMusicLocationType'])
  }

  const totalAdded = newItems.length + resumedCount
  if (totalAdded > 0) {
    scheduleDownloadQueue()
    toast(global.i18n.t('download_tip_batch_added', { num: totalAdded }))
  } else {
    toast(global.i18n.t('download_tip_all_exists'))
  }
  return totalAdded
}

export const startDownloadTasks = (ids: string[]) => {
  for (const id of ids) {
    const item = downloadState.list.find(t => t.id == id)
    if (!item || item.isComplate || item.status == 'run' || item.status == 'waiting') continue
    downloadActions.updateTask(id, {
      status: 'waiting',
      statusText: global.i18n.t('download_status_waiting'),
      speed: '',
    }, true)
  }
  scheduleDownloadQueue()
}

export const startAllDownloadTasks = () => {
  const ids = downloadState.list
    .filter(item => !item.isComplate && (item.status == 'pause' || item.status == 'error'))
    .map(item => item.id)
  if (!ids.length) return
  startDownloadTasks(ids)
}

export const pauseDownloadTasks = (ids: string[]) => {
  for (const id of ids) {
    const item = downloadState.list.find(t => t.id == id)
    if (!item || item.isComplate) continue
    cancelRunningTask(id)
    downloadActions.updateTask(id, {
      status: 'pause',
      speed: '',
      statusText: global.i18n.t('download_status_pause'),
    }, true)
  }
  scheduleDownloadQueue()
}

export const pauseAllDownloadTasks = () => {
  cancelAllRunningTasks()
  const nextList = downloadState.list.map(item => {
    if (item.isComplate) return item
    if (item.status == 'run' || item.status == 'waiting') {
      return {
        ...item,
        status: 'pause' as const,
        speed: '',
        statusText: global.i18n.t('download_status_pause'),
      }
    }
    return item
  })
  downloadActions.setList(nextList, true)
}

export const removeDownloadTasks = async(ids: string[], removeLocalFile = false) => {
  if (!ids.length) return
  const targets = downloadState.list.filter(item => ids.includes(item.id))
  for (const item of targets) {
    cancelRunningTask(item.id)
    if (removeLocalFile) {
      const filePath = await getDownloadFilePath(item)
      if (filePath) {
        await unlink(filePath).catch(() => {})
        const lrcPath = filePath.replace(/\.[^.]+$/, '.lrc')
        if (lrcPath != filePath && await existsFile(lrcPath).catch(() => false)) {
          await unlink(lrcPath).catch(() => {})
        }
        if (Platform.OS == 'ios') {
          const sidecars = [
            `${filePath}.lxmeta.json`,
            `${filePath}.lxcover.jpg`,
            `${filePath}.lxcover.png`,
            `${filePath}.lxcover.gif`,
          ]
          for (const sidecar of sidecars) {
            if (await existsFile(sidecar).catch(() => false)) {
              await unlink(sidecar).catch(() => {})
            }
          }
        }
      }
    }
  }
  downloadActions.removeTasks(ids)
  scheduleDownloadQueue()
}

export const clearCompletedDownloadTasks = () => {
  downloadActions.clearCompleted()
}

export const downloadMusic = (musicInfo: LX.Music.MusicInfoOnline) => {
  const preferred = settingState.setting['download.quality'] ?? 'highest'
  const quality = resolveQuality(musicInfo, preferred)
  return createDownloadTask(musicInfo, quality)
}

export const downloadMusics = (musicInfos: LX.Music.MusicInfo[]) => {
  const preferred = settingState.setting['download.quality'] ?? 'highest'
  return createDownloadTasks(musicInfos, preferred)
}
