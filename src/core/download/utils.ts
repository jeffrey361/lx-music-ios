import { Platform } from 'react-native'
import {
  existsFile,
  externalStorageDirectoryPath,
  mkdir,
  privateStorageDirectoryPath,
} from '@/utils/fs'
import { filterFileName } from '@/utils/common'
import settingState from '@/store/setting/state'
import downloadState from '@/store/download/state'
import { TRY_QUALITYS_LIST } from '@/core/music/utils'
import { checkStoragePermissions, requestStoragePermission } from '@/utils/tools'

export const DOWNLOAD_QUALITY_LIST: LX.Quality[] = ['128k', '320k', 'flac', 'flac24bit']

export const getDefaultDownloadPath = (): string => {
  if (Platform.OS == 'ios') {
    return `${privateStorageDirectoryPath.replace(/\/$/, '')}/Downloads`
  }
  if (externalStorageDirectoryPath) {
    return `${externalStorageDirectoryPath.replace(/\/$/, '')}/Music/LX-Music`
  }
  return `${privateStorageDirectoryPath.replace(/\/$/, '')}/download`
}

export const getDownloadSavePath = (): string => {
  if (Platform.OS == 'ios') {
    return getDefaultDownloadPath()
  }
  const custom = settingState.setting['download.savePath']?.trim()
  return custom || getDefaultDownloadPath()
}

export const getDisplayDownloadPath = (customSavePath?: string): string => {
  if (Platform.OS == 'ios') {
    return global.i18n.t('download_ios_files_path')
  }
  const trimmed = customSavePath?.trim()
  if (trimmed) return trimmed
  return getDefaultDownloadPath()
}

export const joinPath = (dir: string, fileName: string): string => {
  const cleanDir = dir.replace(/\/$/, '')
  return `${cleanDir}/${fileName}`
}

export const getQualityExt = (quality: LX.Quality): LX.Download.FileExt => {
  switch (quality) {
    case 'flac':
    case 'flac24bit':
      return 'flac'
    default:
      return 'mp3'
  }
}

export const buildBaseFileName = (
  musicInfo: Pick<LX.Music.MusicInfoOnline, 'name' | 'singer'>,
  pattern: LX.AppSetting['download.fileName'] = settingState.setting['download.fileName'],
): string => {
  const name = filterFileName(musicInfo.name || 'Unknown').trim() || 'Unknown'
  const singer = filterFileName(musicInfo.singer || '').trim()
  let base: string
  switch (pattern) {
    case '歌手 - 歌名':
      base = singer ? `${singer} - ${name}` : name
      break
    case '歌名':
      base = name
      break
    case '歌名 - 歌手':
    default:
      base = singer ? `${name} - ${singer}` : name
      break
  }
  // 限制文件名长度，避免移动端文件系统 255 字节限制
  return base.length > 100 ? base.slice(0, 100).trim() : base
}

export const buildDownloadFileName = (
  musicInfo: Pick<LX.Music.MusicInfoOnline, 'name' | 'singer'>,
  ext: LX.Download.FileExt,
): string => {
  return `${buildBaseFileName(musicInfo)}.${ext}`
}

export const createTaskId = (musicInfo: LX.Music.MusicInfoOnline, quality: LX.Quality): string => {
  return `${musicInfo.id}_${quality}`
}

export interface QualityOption {
  type: LX.Quality
  size: string
}

export const getAvailableQualities = (musicInfo: LX.Music.MusicInfoOnline): QualityOption[] => {
  const apiQualitys = global.lx.qualityList[musicInfo.source] ?? []
  const metaQualitys = musicInfo.meta._qualitys ?? {}
  const options: QualityOption[] = []

  for (const q of DOWNLOAD_QUALITY_LIST) {
    const info = metaQualitys[q]
    if (!info) continue
    if (apiQualitys.length && !apiQualitys.includes(q)) continue
    options.push({
      type: q,
      size: info.size ?? '',
    })
  }

  // 若音源未上报支持列表或元数据缺少 _qualitys，至少保留 128k 兜底
  if (!options.length) {
    for (const q of DOWNLOAD_QUALITY_LIST) {
      const info = metaQualitys[q]
      if (info) {
        options.push({ type: q, size: info.size ?? '' })
      }
    }
  }
  if (!options.length) {
    options.push({ type: '128k', size: '' })
  }

  return options
}

export const resolveQuality = (
  musicInfo: LX.Music.MusicInfoOnline,
  preferred: LX.Quality | 'highest',
): LX.Quality => {
  const apiQualitys = global.lx.qualityList[musicInfo.source] ?? []
  const metaQualitys = musicInfo.meta._qualitys ?? {}
  const check = (q: LX.Quality) => {
    const hasMeta = Boolean(metaQualitys[q])
    const hasApi = !apiQualitys.length || apiQualitys.includes(q)
    return hasMeta && hasApi
  }

  const order: LX.Quality[] = [...TRY_QUALITYS_LIST, '128k']
  if (preferred == 'highest') {
    return order.find(check) ?? '128k'
  }
  const startIdx = order.indexOf(preferred)
  const candidates = startIdx >= 0 ? order.slice(startIdx) : order
  return candidates.find(check) ?? '128k'
}

export const ensureDownloadDir = async(dir: string): Promise<void> => {
  if (Platform.OS != 'ios' && !dir.startsWith('content://') && !dir.startsWith(privateStorageDirectoryPath)) {
    const granted = await checkStoragePermissions()
    if (!granted) {
      const req = await requestStoragePermission()
      if (req !== true) {
        throw new Error(global.i18n.t('download_error_permission'))
      }
    }
  }
  if (!dir.startsWith('content://')) {
    const exist = await existsFile(dir).catch(() => false)
    if (!exist) {
      await mkdir(dir)
    }
  }
}

export const getDownloadFilePath = async(item: LX.Download.ListItem): Promise<string> => {
  if (item.metadata.filePath) {
    if (await existsFile(item.metadata.filePath).catch(() => false)) {
      return item.metadata.filePath
    }
  }
  // 兼容 iOS 重装/更新后沙盒容器路径变更及 Android 自定义路径切换
  const fallback = joinPath(getDownloadSavePath(), item.metadata.fileName)
  if (fallback != item.metadata.filePath) {
    if (await existsFile(fallback).catch(() => false)) {
      return fallback
    }
  }
  return ''
}

export const findDownloadedMusicPath = async(musicInfo: LX.Music.MusicInfoOnline): Promise<string> => {
  const candidates = downloadState.list.filter(
    item => item.isComplate && item.metadata.musicInfo.id == musicInfo.id,
  )
  for (const item of candidates) {
    const filePath = await getDownloadFilePath(item)
    if (filePath) return filePath
  }
  return ''
}
